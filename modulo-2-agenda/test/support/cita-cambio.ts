// Feature M2-007
import { randomUUID } from 'node:crypto';
import {
  HorarioOcupadoError,
  MascotaConCitaEnEseHorarioError,
} from '../../src/domain/errors/citas.error';
import { VersionEnConflictoError } from '../../src/domain/errors/error-dominio';
import type { CambioCita } from '../../src/domain/model/citas/cambio-cita';
import { rangosSeCruzan } from '../../src/domain/model/horarios/bloqueo';
import { esCitaActiva } from '../../src/domain/model/horarios/cita-en-agenda';
import type {
  ActualizacionCita,
  CitaCambioRepositoryPort,
} from '../../src/domain/ports/out/citas/cita-cambio.repository.port';
import type { HorariosRepositoryPort } from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { CitasEnMemoria } from './citas';

export class CambiosCitaEnMemoria extends CitasEnMemoria implements CitaCambioRepositoryPort {
  private readonly versiones = new Map<string, number>();
  readonly historial: (CambioCita & { cambioId: string })[] = [];

  constructor(private readonly horarios: Pick<HorariosRepositoryPort, 'obtenerAgenda'>) {
    super();
  }

  limpiar() {
    this.citas.clear();
    this.estadosAgenda.clear();
    this.versiones.clear();
    this.historial.length = 0;
  }

  override async obtenerDetalleAgenda(clinicaId: string, citaId: string) {
    const detalle = await super.obtenerDetalleAgenda(clinicaId, citaId);
    return detalle && { ...detalle, version: this.versiones.get(citaId) ?? 1 };
  }

  async bloquear(clinicaId: string, citaId: string) {
    const cita = this.citas.get(citaId);
    const detalle = await this.obtenerDetalleAgenda(clinicaId, citaId);
    return cita && detalle
      ? {
          ...detalle,
          duracionMin: cita.servicio?.duracionMin ?? null,
          zonaHoraria: cita.zonaHoraria,
        }
      : null;
  }

  async actualizar(clinicaId: string, citaId: string, version: number, cambio: ActualizacionCita) {
    const cita = this.citas.get(citaId);
    if (cita?.clinicaId !== clinicaId || (this.versiones.get(citaId) ?? 1) !== version) {
      throw new VersionEnConflictoError();
    }
    if (cambio.estado === 'PROGRAMADA' && cita.tipo === 'PROGRAMADA') {
      const conflictos = [...this.citas].filter(
        ([id, otra]) =>
          id !== citaId &&
          otra.clinicaId === clinicaId &&
          otra.tipo === 'PROGRAMADA' &&
          esCitaActiva({ tipo: otra.tipo, estado: this.estadosAgenda.get(id) ?? otra.estado }) &&
          rangosSeCruzan(cambio, otra),
      );
      if (
        conflictos.some(
          ([, otra]) => otra.veterinario?.veterinarioId === cambio.veterinario.veterinarioId,
        )
      ) {
        throw new HorarioOcupadoError();
      }
      if (
        conflictos.some(([, otra]) => otra.ficha.mascota.mascotaId === cita.ficha.mascota.mascotaId)
      ) {
        throw new MascotaConCitaEnEseHorarioError();
      }
      this.citas.set(citaId, {
        ...cita,
        inicio: cambio.inicio,
        fin: cambio.fin,
        veterinario: cambio.veterinario,
        agendadaEn: cambio.ahora,
      });
    }
    this.estadosAgenda.set(citaId, cambio.estado);
    this.versiones.set(citaId, version + 1);
  }

  async registrar(cambio: CambioCita) {
    this.historial.push({ ...cambio, cambioId: randomUUID() });
  }

  async listarCambios(clinicaId: string, citaId: string) {
    const filas = this.historial.filter(
      (cambio) => cambio.citaId === citaId && cambio.clinicaId === clinicaId,
    );
    const veterinario = async (id: string | null) => {
      const agenda = id ? await this.horarios.obtenerAgenda(clinicaId, id) : null;
      return agenda ? { veterinarioId: agenda.veterinarioId, nombre: agenda.nombre } : null;
    };
    return Promise.all(
      filas
        .sort(
          (a, b) =>
            a.registradoEn.getTime() - b.registradoEn.getTime() ||
            a.cambioId.localeCompare(b.cambioId),
        )
        .map(
          async ({
            clinicaId: _clinica,
            citaId: _cita,
            registradoPor,
            registradoPorNombre,
            veterinarioAnteriorId,
            veterinarioNuevoId,
            ...fila
          }) => ({
            ...fila,
            veterinarioAnterior: await veterinario(veterinarioAnteriorId),
            veterinarioNuevo: await veterinario(veterinarioNuevoId),
            registradoPor: registradoPor
              ? { usuarioId: registradoPor, nombre: registradoPorNombre }
              : null,
          }),
        ),
    );
  }
}
