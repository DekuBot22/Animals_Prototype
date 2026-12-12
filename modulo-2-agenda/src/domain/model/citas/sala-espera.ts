// Feature M2-009
import { fechaConOffset, fechaLocal } from '../shared/fechas';
import { calcularEnZona } from './calcular-en-zona';
import { rangoDelDia } from './calculadora-disponibilidad';
import type { DetalleCitaGuardada } from './agenda';

export const ESTADOS_SALA = ['EN_SALA', 'EN_ATENCION'] as const;
export type EstadoSala = (typeof ESTADOS_SALA)[number];

export interface CitaEnSalaGuardada
  extends Pick<
    DetalleCitaGuardada,
    | 'citaId'
    | 'tipo'
    | 'inicio'
    | 'llegadaEn'
    | 'mascotaId'
    | 'mascotaNombre'
    | 'especieNombre'
    | 'alertas'
    | 'tutorNombre'
    | 'servicioId'
    | 'servicioNombre'
    | 'veterinarioId'
    | 'veterinarioNombre'
    | 'version'
  > {
  estado: EstadoSala;
  atencionIniciadaEn: Date | null;
  atiendeVeterinarioId: string | null;
  atiendeVeterinarioNombre: string | null;
}

export class SalaEspera {
  readonly rango: ReturnType<typeof rangoDelDia>;

  constructor(
    private readonly ahora: Date,
    private readonly zona: string,
  ) {
    this.rango = calcularEnZona('fecha', () => rangoDelDia(fechaLocal(ahora, zona), zona));
  }

  proyectar(citas: CitaEnSalaGuardada[]) {
    return [...citas].sort(ordenEnSala).map((cita) => {
      const hasta = cita.estado === 'EN_SALA' ? this.ahora : cita.atencionIniciadaEn;
      return {
        citaId: cita.citaId,
        tipo: cita.tipo,
        estado: cita.estado,
        mascota: {
          mascotaId: cita.mascotaId,
          nombre: cita.mascotaNombre,
          especie: cita.especieNombre,
        },
        alertas: cita.alertas,
        tutorNombre: cita.tutorNombre,
        servicio:
          cita.servicioId && cita.servicioNombre !== null
            ? { servicioId: cita.servicioId, nombre: cita.servicioNombre }
            : null,
        veterinarioAsignado: veterinario(cita.veterinarioId, cita.veterinarioNombre),
        atiende: veterinario(cita.atiendeVeterinarioId, cita.atiendeVeterinarioNombre),
        llegadaEn: cita.llegadaEn ? fechaConOffset(cita.llegadaEn, this.zona) : null,
        minutosEspera:
          cita.llegadaEn && hasta
            ? Math.max(0, Math.floor((hasta.getTime() - cita.llegadaEn.getTime()) / 60_000))
            : 0,
        version: cita.version,
      };
    });
  }
}

export type ItemSalaEspera = ReturnType<SalaEspera['proyectar']>[number];

function veterinario(veterinarioId: string | null, nombre: string | null) {
  return veterinarioId && nombre !== null ? { veterinarioId, nombre } : null;
}

function ordenEnSala(a: CitaEnSalaGuardada, b: CitaEnSalaGuardada): number {
  if (a.tipo !== b.tipo) return a.tipo === 'URGENCIA' ? -1 : 1;

  function instante(cita: CitaEnSalaGuardada) {
    return cita.tipo === 'URGENCIA' ? (cita.llegadaEn ?? cita.inicio) : cita.inicio;
  }
  return (
    instante(a).getTime() - instante(b).getTime() ||
    (a.citaId < b.citaId ? -1 : a.citaId > b.citaId ? 1 : 0)
  );
}
