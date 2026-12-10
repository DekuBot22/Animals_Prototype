// Feature M2-001
// Feature M2-005
import { rangosSeCruzan, type Rango } from './bloqueo';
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

export const ESTADOS_CITA_ACTIVA: readonly string[] = ['PROGRAMADA', 'EN_SALA', 'EN_ATENCION'];

export function esCitaActiva(cita: Pick<CitaEnAgenda, 'estado' | 'tipo'>): boolean {
  return (
    (cita.tipo === 'PROGRAMADA' || cita.tipo === 'URGENCIA') &&
    ESTADOS_CITA_ACTIVA.includes(cita.estado)
  );
}

export function citaSeCruzaConRango(cita: CitaEnAgenda, rango: Rango): boolean {
  return cita.tipo === 'URGENCIA' && cita.inicio.getTime() === cita.fin.getTime()
    ? rango.inicio <= cita.inicio && cita.inicio < rango.fin
    : rangosSeCruzan(cita, rango);
}

export function resumirCita(cita: CitaEnAgenda, zona: string): ResumenCita {
  return {
    citaId: cita.citaId,
    inicio: fechaConOffset(cita.inicio, zona),
    mascotaNombre: cita.mascotaNombre,
  };
}
