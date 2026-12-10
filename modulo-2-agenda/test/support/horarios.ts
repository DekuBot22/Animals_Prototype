// Feature M2-001
// Feature M2-006
import { randomUUID } from 'node:crypto';
import { VersionEnConflictoError } from '../../src/domain/errors/error-dominio';
import type {
  AgendaGuardada,
  VeterinarioPlataforma,
} from '../../src/domain/model/horarios/agenda-veterinario';
import type { BloqueoGuardado, DatosBloqueo } from '../../src/domain/model/horarios/bloqueo';
import type { CitaEnAgenda } from '../../src/domain/model/horarios/cita-en-agenda';
import type { DatosClinicaSede } from '../../src/domain/model/horarios/datos-clinica-sede';
import type { DatosFranja } from '../../src/domain/model/horarios/franja';
import type {
  FiltroBloqueos,
  HorariosRepositoryPort,
} from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { SEDE_1, SEDE_2, USUARIO_1 } from './tokens';

export const VETERINARIO = USUARIO_1;
export const CLINICA_B = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const INSTANTE = new Date('2026-12-08T15:00:00Z');
export const VET_M0: VeterinarioPlataforma = {
  veterinarioId: VETERINARIO,
  nombre: 'Dra. Gómez',
  sedes: [SEDE_1, SEDE_2],
};
export const DATOS_M0: DatosClinicaSede = {
  clinica: { nombreComercial: 'Patitas', zonaHoraria: 'America/Bogota' },
  sedes: [
    { sedeId: SEDE_1, nombre: 'Centro', direccion: 'Calle 10', telefono: null, activa: true },
    { sedeId: SEDE_2, nombre: 'Norte', direccion: 'Calle 90', telefono: '1234567', activa: true },
  ],
};
export const FRANJA: DatosFranja = {
  sedeId: SEDE_1,
  diaSemana: 1,
  horaInicio: '08:00',
  horaFin: '12:00',
};

export function cita(datos: Partial<CitaEnAgenda> = {}): CitaEnAgenda {
  return {
    citaId: randomUUID(),
    sedeId: SEDE_1,
    mascotaNombre: 'Luna',
    inicio: new Date('2026-12-21T09:00:00-05:00'),
    fin: new Date('2026-12-21T09:30:00-05:00'),
    tipo: 'PROGRAMADA',
    estado: 'PROGRAMADA',
    ...datos,
  };
}

interface CopiasClinica {
  agendas: Map<string, AgendaGuardada>;
  bloqueos: Map<string, BloqueoGuardado>;
  datos: DatosClinicaSede | null;
}

export class HorariosEnMemoria implements HorariosRepositoryPort {
  private readonly clinicas = new Map<string, CopiasClinica>();

  limpiar() {
    this.clinicas.clear();
  }

  private copias(clinicaId: string): CopiasClinica {
    let copia = this.clinicas.get(clinicaId);
    if (!copia) {
      copia = { agendas: new Map(), bloqueos: new Map(), datos: null };
      this.clinicas.set(clinicaId, copia);
    }
    return copia;
  }

  async listarAgendas(
    clinicaId: string,
    sedeId?: string,
    opciones?: { incluirHistoricas: boolean },
  ) {
    const agendas = [...this.copias(clinicaId).agendas.values()];
    if (sedeId && opciones?.incluirHistoricas) {
      return agendas.map((agenda) => ({
        ...agenda,
        franjas: agenda.franjas.filter((franja) => franja.sedeId === sedeId),
      }));
    }
    return sedeId
      ? agendas.filter(
          (a) =>
            a.activoEnM0 && a.sedes.includes(sedeId) && a.franjas.some((f) => f.sedeId === sedeId),
        )
      : agendas;
  }

  async obtenerAgenda(clinicaId: string, veterinarioId: string) {
    return this.copias(clinicaId).agendas.get(veterinarioId) ?? null;
  }

  async sincronizarVeterinarios(
    clinicaId: string,
    activos: readonly VeterinarioPlataforma[],
    sincronizadoEn: Date,
  ) {
    const { agendas } = this.copias(clinicaId);
    for (const agenda of agendas.values()) {
      if (!activos.some((activo) => activo.veterinarioId === agenda.veterinarioId)) {
        agendas.set(agenda.veterinarioId, { ...agenda, activoEnM0: false, sincronizadoEn });
      }
    }
    for (const activo of activos) {
      const anterior = agendas.get(activo.veterinarioId);
      agendas.set(activo.veterinarioId, {
        ...activo,
        activoEnM0: true,
        sincronizadoEn,
        version: anterior?.version ?? 0,
        franjas: anterior?.franjas ?? [],
      });
    }
  }

  async reemplazarFranjas(
    clinicaId: string,
    veterinario: VeterinarioPlataforma,
    franjas: readonly DatosFranja[],
    version: number,
    sincronizadoEn: Date,
  ) {
    const { agendas } = this.copias(clinicaId);
    if ((agendas.get(veterinario.veterinarioId)?.version ?? 0) !== version)
      throw new VersionEnConflictoError();
    agendas.set(veterinario.veterinarioId, {
      ...veterinario,
      activoEnM0: true,
      sincronizadoEn,
      version: version + 1,
      franjas: [...franjas],
    });
    return version + 1;
  }

  async quitarFranjas(clinicaId: string, veterinarioId: string, version: number) {
    const { agendas } = this.copias(clinicaId);
    const agenda = agendas.get(veterinarioId);
    if (!agenda || agenda.version !== version) throw new VersionEnConflictoError();
    const nuevaVersion = version + 1;
    agendas.set(veterinarioId, { ...agenda, franjas: [], version: nuevaVersion });
    return nuevaVersion;
  }

  async listarBloqueos(clinicaId: string, filtro: FiltroBloqueos) {
    return [...this.copias(clinicaId).bloqueos.values()].filter(
      (b) =>
        (!filtro.veterinarioId || filtro.veterinarioId === b.veterinarioId) &&
        (!filtro.desde || b.fin > filtro.desde) &&
        (!filtro.hasta || b.inicio < filtro.hasta),
    );
  }

  async agregarBloqueo(clinicaId: string, usuarioId: string, datos: DatosBloqueo) {
    const bloqueoId = randomUUID();
    this.copias(clinicaId).bloqueos.set(bloqueoId, {
      ...datos,
      bloqueoId,
      creadoPor: usuarioId,
      creadoEn: INSTANTE,
    });
    return bloqueoId;
  }

  async eliminarBloqueo(clinicaId: string, bloqueoId: string) {
    return this.copias(clinicaId).bloqueos.delete(bloqueoId);
  }

  async sincronizarClinicaSedes(clinicaId: string, datos: DatosClinicaSede) {
    this.copias(clinicaId).datos = {
      clinica: { ...datos.clinica },
      sedes: datos.sedes.map((sede) => ({ ...sede })),
    };
  }

  async leerClinicaSedes(clinicaId: string) {
    return this.copias(clinicaId).datos;
  }
}
