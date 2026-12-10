// Feature M2-005
// Feature M2-007
import { peticion } from './http';

export interface MascotaEncontrada {
  mascotaId: string;
  nombre: string;
  numeroHistoria: string;
  estado: 'ACTIVA' | 'FALLECIDA';
  tutor: { nombre: string };
}

export interface PaginaMascotas {
  items: MascotaEncontrada[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface VeterinarioCita {
  veterinarioId: string;
  nombre: string;
}

export interface EspacioDisponible {
  inicio: string;
  fin: string;
  veterinarioId: string;
  veterinarioNombre: string;
}

interface ConsultaDisponibilidad {
  fecha: string;
  servicioId: string;
  veterinarioId?: string;
  citaId?: string;
}

export function buscarMascotas(q: string, pagina: number) {
  return peticion<PaginaMascotas>('/api/pacientes/mascotas', { consulta: { q, pagina } });
}

export function serviciosAgendables() {
  return peticion<{ items: { servicioId: string; nombre: string; duracionMin: number }[] }>(
    '/api/pacientes/servicios',
  );
}

export function veterinariosDeSede(sedeId: string) {
  return peticion<{ items: VeterinarioCita[] }>('/api/veterinarios', { sedeId });
}

export function consultarDisponibilidad(sedeId: string, consulta: ConsultaDisponibilidad) {
  return peticion<{ duracionMin: number; espacios: EspacioDisponible[] }>('/api/disponibilidad', {
    sedeId,
    consulta: { ...consulta },
  });
}

export function agendarCita(
  sedeId: string,
  body: {
    mascotaId: string;
    servicioId: string;
    veterinarioId: string;
    inicio: string;
    motivo?: string;
    notas?: string;
  },
) {
  return peticion<{
    citaId: string;
    estado: 'PROGRAMADA';
    inicio: string;
    fin: string;
    version: number;
  }>('/api/citas', { method: 'POST', sedeId, body });
}

export function registrarUrgencia(
  sedeId: string,
  body: { mascotaId: string; veterinarioId?: string; motivo: string },
) {
  return peticion<{ citaId: string; tipo: 'URGENCIA'; estado: 'EN_SALA'; version: number }>(
    '/api/citas/urgencias',
    { method: 'POST', sedeId, body },
  );
}
