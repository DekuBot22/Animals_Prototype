// Feature M2-005
// Feature M2-007
// Feature M2-006
// Feature M2-008
import type { DetalleCitaGuardada, EstadoAgenda } from '../../src/domain/model/citas/agenda';
import { randomUUID } from 'node:crypto';
import {
  HorarioOcupadoError,
  MascotaConCitaEnEseHorarioError,
} from '../../src/domain/errors/citas.error';
import type { Cita } from '../../src/domain/model/citas/cita';
import { rangosSeCruzan, type Rango } from '../../src/domain/model/horarios/bloqueo';
import { citaSeCruzaConRango, esCitaActiva } from '../../src/domain/model/horarios/cita-en-agenda';
import type {
  CitaRepositoryPort,
  FiltrosAgenda,
} from '../../src/domain/ports/out/citas/cita.repository.port';
import type { CitasEnRangoPort } from '../../src/domain/ports/out/horarios/citas-en-rango.port';
import type { TransaccionPort } from '../../src/domain/ports/out/transaccion.port';
import { VET_M0 } from './horarios';

export const OTRO_VETERINARIO = {
  ...VET_M0,
  veterinarioId: '7569b6e1-356f-4ddd-ae1e-2e82de8ab804',
  nombre: 'Dr. Ruiz',
};
export const FECHA_CITA = '2026-12-21';
export const fechaCita = (hora: string, fecha = FECHA_CITA) =>
  new Date(`${fecha}T${hora}:00-05:00`);

export const transaccionEnMemoria: TransaccionPort = {
  ejecutar: async (trabajo) => trabajo({ __tipo: 'ContextoTransaccion' }),
};

export class CitasEnMemoria implements CitaRepositoryPort, CitasEnRangoPort {
  readonly citas = new Map<string, Cita>();
  protected readonly versiones = new Map<string, number>();
  protected readonly llegadas = new Map<string, Date>();

  async insertar(cita: Cita) {
    if (cita.tipo === 'PROGRAMADA') {
      const posibles = [...this.citas].filter(
        ([id, otra]) =>
          otra.clinicaId === cita.clinicaId &&
          otra.tipo === 'PROGRAMADA' &&
          esCitaActiva({ tipo: otra.tipo, estado: this.estadosAgenda.get(id) ?? otra.estado }) &&
          rangosSeCruzan(otra, cita),
      );
      if (
        posibles.some(
          ([, otra]) => otra.veterinario?.veterinarioId === cita.veterinario.veterinarioId,
        )
      ) {
        throw new HorarioOcupadoError();
      }
      if (
        posibles.some(([, otra]) => otra.ficha.mascota.mascotaId === cita.ficha.mascota.mascotaId)
      ) {
        throw new MascotaConCitaEnEseHorarioError();
      }
    }
    const citaId = randomUUID();
    this.citas.set(citaId, structuredClone(cita));
    return citaId;
  }

  async listarProgramadas(clinicaId: string, veterinarios: readonly string[], rango: Rango) {
    return this.resumenes(clinicaId).filter(
      (cita) =>
        veterinarios.includes(cita.veterinarioId) &&
        cita.tipo === 'PROGRAMADA' &&
        rangosSeCruzan(cita, rango),
    );
  }

  async listar({
    clinicaId,
    veterinarioId,
    desde,
    hasta,
  }: Parameters<CitasEnRangoPort['listar']>[0]) {
    const rango = { inicio: desde, fin: hasta ?? new Date(8.64e15) };
    return this.resumenes(clinicaId).filter(
      (cita) => cita.veterinarioId === veterinarioId && citaSeCruzaConRango(cita, rango),
    );
  }

  readonly estadosAgenda = new Map<string, EstadoAgenda>();

  async listarAgenda(clinicaId: string, sedeId: string, rango: Rango, filtros: FiltrosAgenda) {
    return [...this.citas]
      .filter(
        ([, cita]) =>
          cita.clinicaId === clinicaId &&
          cita.sedeId === sedeId &&
          rango.inicio <= cita.inicio &&
          cita.inicio < rango.fin &&
          (!filtros.veterinarioId || cita.veterinario?.veterinarioId === filtros.veterinarioId),
      )
      .map(([id, cita]) => this.detalleDe(id, cita))
      .filter((cita) => !filtros.estado || filtros.estado === cita.estado)
      .sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || a.citaId.localeCompare(b.citaId));
  }

  async obtenerDetalleAgenda(clinicaId: string, citaId: string) {
    const cita = this.citas.get(citaId);
    return cita?.clinicaId === clinicaId ? this.detalleDe(citaId, cita) : null;
  }

  private detalleDe(citaId: string, cita: Cita): DetalleCitaGuardada {
    const {
      ficha: { mascota, tutor },
      veterinario,
      servicio,
    } = cita;
    return {
      citaId,
      sedeId: cita.sedeId,
      tipo: cita.tipo,
      estado: this.estadosAgenda.get(citaId) ?? cita.estado,
      inicio: cita.inicio,
      fin: cita.fin,
      mascotaId: mascota.mascotaId,
      mascotaNombre: mascota.nombre,
      especieNombre: mascota.especie.nombre,
      alertas: mascota.alertas,
      tutorId: tutor.tutorId,
      tutorNombre: tutor.nombre,
      tutorEmail: tutor.email,
      tutorTelefono: tutor.telefono,
      veterinarioId: veterinario?.veterinarioId ?? null,
      veterinarioNombre: veterinario?.nombre ?? null,
      servicioId: servicio?.servicioId ?? null,
      servicioNombre: servicio?.nombre ?? null,
      motivo: cita.motivo ?? null,
      notas: cita.notas ?? null,
      llegadaEn: this.llegadas.get(citaId) ?? cita.llegadaEn,
      version: this.versiones.get(citaId) ?? 1,
      zonaHoraria: cita.zonaHoraria,
    };
  }

  private resumenes(clinicaId: string) {
    return [...this.citas].flatMap(([citaId, cita]) => {
      const estado = this.estadosAgenda.get(citaId) ?? cita.estado;
      if (
        cita.clinicaId !== clinicaId ||
        !cita.veterinario ||
        !esCitaActiva({ tipo: cita.tipo, estado })
      )
        return [];
      return [
        {
          citaId,
          veterinarioId: cita.veterinario.veterinarioId,
          tipo: cita.tipo,
          estado,
          sedeId: cita.sedeId,
          inicio: cita.inicio,
          fin: cita.fin,
          mascotaNombre: cita.ficha.mascota.nombre,
        },
      ];
    });
  }
}
