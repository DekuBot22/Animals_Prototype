// Feature M2-005
import type { Rango } from '../horarios/bloqueo';
import type { VeterinarioPlataforma } from '../horarios/agenda-veterinario';
import type { FichaPaciente } from './ficha-paciente';
import type { ServicioAgendable } from './servicio-agendable';

export interface DatosCita {
  clinicaId: string;
  sedeId: string;
  usuarioId: string;
  zonaHoraria: string;
  agendadaEn: Date;
  ficha: FichaPaciente;
  motivo?: string;
  notas?: string;
}

type VeterinarioCita = Pick<VeterinarioPlataforma, 'veterinarioId' | 'nombre'>;

export type Cita = DatosCita &
  Rango &
  (
    | {
        tipo: 'PROGRAMADA';
        estado: 'PROGRAMADA';
        llegadaEn: null;
        veterinario: VeterinarioCita;
        servicio: ServicioAgendable & { servicioId: string };
      }
    | {
        tipo: 'URGENCIA';
        estado: 'EN_SALA';
        llegadaEn: Date;
        veterinario: VeterinarioCita | null;
        servicio: null;
      }
  );

export function rangoDeCita(inicio: Date, duracionMin: number): Rango {
  return { inicio, fin: new Date(inicio.getTime() + duracionMin * 60_000) };
}

export function citaProgramada(
  datos: DatosCita,
  inicio: Date,
  veterinario: VeterinarioCita,
  servicio: ServicioAgendable & { servicioId: string },
): Cita {
  return {
    ...datos,
    ...rangoDeCita(inicio, servicio.duracionMin),
    veterinario,
    servicio,
    tipo: 'PROGRAMADA',
    estado: 'PROGRAMADA',
    llegadaEn: null,
  };
}

export function citaUrgente(
  datos: DatosCita & { motivo: string },
  veterinario: VeterinarioCita | null,
): Cita {
  const instante = datos.agendadaEn;
  return {
    ...datos,
    veterinario,
    servicio: null,
    tipo: 'URGENCIA',
    estado: 'EN_SALA',
    inicio: instante,
    fin: instante,
    llegadaEn: instante,
  };
}
