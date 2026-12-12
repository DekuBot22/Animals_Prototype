// Feature M2-007
// Feature M2-008
// Feature M2-009
// Feature M2-010
import { randomUUID } from 'node:crypto';
import {
  HorarioOcupadoError,
  MascotaConCitaEnEseHorarioError,
} from '../../src/domain/errors/citas.error';
import { VersionEnConflictoError } from '../../src/domain/errors/error-dominio';
import type { CambioCita } from '../../src/domain/model/citas/cambio-cita';
import type { EstadoAgenda } from '../../src/domain/model/citas/agenda';
import type { CitaEnSalaGuardada } from '../../src/domain/model/citas/sala-espera';
import { rangosSeCruzan } from '../../src/domain/model/horarios/bloqueo';
import { esCitaActiva } from '../../src/domain/model/horarios/cita-en-agenda';
import type {
  ActualizacionCita,
  CitaCambioRepositoryPort,
  VeterinarioCambio,
} from '../../src/domain/ports/out/citas/cita-cambio.repository.port';
import type { SalaEsperaRepositoryPort } from '../../src/domain/ports/out/citas/sala-espera.repository.port';
import type { HorariosRepositoryPort } from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { CitasEnMemoria } from './citas';

export class CambiosCitaEnMemoria extends CitasEnMemoria implements CitaCambioRepositoryPort {
  readonly historial: (CambioCita & { cambioId: string })[] = [];
  readonly atenciones = new Map<string, { inicio: Date; atiende: VeterinarioCambio }>();
  readonly cierres = new Map<string, { atencionId: string; atendidaEn: Date }>();

  constructor(private readonly horarios: Pick<HorariosRepositoryPort, 'obtenerAgenda'>) {
    super();
  }

  limpiar() {
    this.citas.clear();
    this.estadosAgenda.clear();
    this.versiones.clear();
    this.llegadas.clear();
    this.atenciones.clear();
    this.cierres.clear();
    this.historial.length = 0;
  }

  async bloquear(clinicaId: string, citaId: string) {
    const cita = this.citas.get(citaId);
    const detalle = await this.obtenerDetalleAgenda(clinicaId, citaId);
    return cita && detalle
      ? {
          ...detalle,
          duracionMin: cita.servicio?.duracionMin ?? null,
          zonaHoraria: cita.zonaHoraria,
          atiendeVeterinarioId: this.atenciones.get(citaId)?.atiende.veterinarioId ?? null,
          atencionId: this.cierres.get(citaId)?.atencionId ?? null,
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
    if (cambio.estado === 'EN_SALA') {
      if (cambio.desdeAtencion) this.atenciones.delete(citaId);
      else this.llegadas.set(citaId, cambio.ahora);
    }
    if (cambio.estado === 'EN_ATENCION') {
      this.atenciones.set(citaId, { inicio: cambio.ahora, atiende: cambio.atiende });
    }
    if (cambio.estado === 'ATENDIDA') {
      this.cierres.set(citaId, { atencionId: cambio.atencionId, atendidaEn: cambio.atendidaEn });
    }
    this.estadosAgenda.set(citaId, cambio.estado);
    this.versiones.set(citaId, version + 1);
  }

  fijarEstado(citaId: string, estado: EstadoAgenda, llegada: Date) {
    this.estadosAgenda.set(citaId, estado);
    this.llegadas.set(citaId, llegada);
  }

  readonly sala: SalaEsperaRepositoryPort = {
    listar: async (clinicaId, sedeId, rango) => {
      const citas = await this.listarAgenda(clinicaId, sedeId, rango, {});
      return citas.flatMap((cita): CitaEnSalaGuardada[] => {
        if (cita.estado !== 'EN_SALA' && cita.estado !== 'EN_ATENCION') return [];
        const atencion = this.atenciones.get(cita.citaId);
        return [
          {
            ...cita,
            estado: cita.estado,
            atencionIniciadaEn: atencion?.inicio ?? null,
            atiendeVeterinarioId: atencion?.atiende.veterinarioId ?? null,
            atiendeVeterinarioNombre: atencion?.atiende.nombre ?? null,
          },
        ];
      });
    },
  };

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
