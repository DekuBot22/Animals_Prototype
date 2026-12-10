// Feature M2-001
import type { Rango } from './bloqueo';
import { fechaConOffset } from '../shared/fechas';

export interface CitaEnAgenda extends Rango {
  citaId: string;
  sedeId: string;
  mascotaNombre: string;
  estado: string;
  tipo: string;
}

export interface ResumenCita {
  citaId: string;
  inicio: string;
  mascotaNombre: string;
}

const ESTADOS_ACTIVOS = new Set(['PROGRAMADA', 'EN_SALA', 'EN_ATENCION']);

export function esCitaActiva(cita: Pick<CitaEnAgenda, 'estado' | 'tipo'>): boolean {
  return (
    (cita.tipo === 'PROGRAMADA' || cita.tipo === 'URGENCIA') && ESTADOS_ACTIVOS.has(cita.estado)
  );
}

export function resumirCita(cita: CitaEnAgenda, zona: string): ResumenCita {
  return {
    citaId: cita.citaId,
    inicio: fechaConOffset(cita.inicio, zona),
    mascotaNombre: cita.mascotaNombre,
  };
}
