// Feature M2-006
// Feature M2-008
import type { VeterinarioCita } from './citas';
import { peticion } from './http';

export const ESTADOS: Record<string, string> = {
  PROGRAMADA: 'Programada',
  EN_SALA: 'En sala',
  EN_ATENCION: 'En atención',
  ATENDIDA: 'Atendida',
  CANCELADA: 'Cancelada',
  NO_ASISTIO: 'No asistió',
};

export const MOTIVOS: Record<string, string> = {
  VACACIONES: 'Vacaciones',
  PERMISO: 'Permiso',
  CAPACITACION: 'Capacitación',
  OTRO: 'Otro',
};

interface VeterinarioAgenda extends VeterinarioCita {
  activo: boolean;
}

export interface CitaAgenda {
  citaId: string;
  tipo: 'PROGRAMADA' | 'URGENCIA';
  estado: string;
  inicio: string;
  fin: string;
  mascota: { mascotaId: string; nombre: string };
  tutorNombre: string;
  servicio: { servicioId: string; nombre: string } | null;
  veterinario: VeterinarioAgenda | null;
  llegadaEn?: string | null;
  version: number;
}

export interface DetalleCita extends Omit<CitaAgenda, 'mascota' | 'tutorNombre'> {
  mascota: CitaAgenda['mascota'] & { especie: string; alertas: { tipo: string; texto: string }[] };
  tutor: { tutorId: string; nombre: string; email: string | null; telefono: string | null };
  motivo: string | null;
  notas: string | null;
  llegadaEn: string | null;
}

export interface FranjaAgenda {
  veterinarioId: string;
  diaSemana: number;
  horaInicio: string;
  horaFin: string;
}

export interface BloqueoAgenda {
  bloqueoId: string;
  veterinarioId: string;
  inicio: string;
  fin: string;
  motivo: string;
}

export interface AgendaConsultada {
  items: CitaAgenda[];
  veterinarios: VeterinarioAgenda[];
  franjas: FranjaAgenda[];
  bloqueos: BloqueoAgenda[];
}

export function consultarAgenda(
  sedeId: string,
  consulta: { desde: string; hasta: string; veterinarioId: string; estado: string },
) {
  return peticion<AgendaConsultada>('/api/citas', { sedeId, consulta });
}

export function consultarDetalle(citaId: string) {
  return peticion<DetalleCita>(`/api/citas/${encodeURIComponent(citaId)}`);
}
