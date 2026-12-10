// Feature M2-001
import { peticion, type CitaEnErrorApi } from './http';

export interface Franja {
  sedeId: string;
  diaSemana: number;
  horaInicio: string;
  horaFin: string;
}

export interface Veterinario {
  veterinarioId: string;
  nombre: string;
  sedes: string[];
  activoEnM0: boolean;
  version: number;
  franjas: Franja[];
}

export interface ListaVeterinarios {
  origen: 'PLATAFORMA' | 'COPIA_LOCAL';
  sincronizadoEn: string | null;
  sedes: SedeHorarios[];
  items: Veterinario[];
}

export interface DatosBloqueo {
  veterinarioId: string;
  inicio: string;
  fin: string;
  motivo: 'VACACIONES' | 'PERMISO' | 'CAPACITACION' | 'OTRO';
  observacion?: string;
}

export interface Bloqueo extends DatosBloqueo {
  bloqueoId: string;
}

export interface SedeHorarios {
  sedeId: string;
  nombre: string;
  activa: boolean;
}

export function listarVeterinarios() {
  return peticion<ListaVeterinarios>('/admin/veterinarios');
}

export function guardarFranjas(veterinarioId: string, franjas: Franja[], version: number) {
  return peticion<{ version: number; citasFueraDeHorario: CitaEnErrorApi[] }>(
    `/admin/veterinarios/${encodeURIComponent(veterinarioId)}/franjas`,
    { method: 'PUT', body: { franjas, version } },
  );
}

export function listarBloqueos() {
  return peticion<{ items: Bloqueo[] }>('/admin/bloqueos');
}

export function crearBloqueo(datos: DatosBloqueo) {
  return peticion<{ bloqueoId: string }>('/admin/bloqueos', { method: 'POST', body: datos });
}

export function eliminarBloqueo(bloqueoId: string) {
  return peticion(`/admin/bloqueos/${encodeURIComponent(bloqueoId)}`, { method: 'DELETE' });
}

export function sincronizarPlataforma() {
  return peticion<{ clinica: { zonaHoraria: string }; sedes: SedeHorarios[] }>(
    '/admin/plataforma/sincronizar',
    { method: 'POST' },
  );
}
