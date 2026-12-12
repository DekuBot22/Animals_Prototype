// Feature M2-009
import { peticion } from './http';

interface Veterinario {
  veterinarioId: string;
  nombre: string;
}

export interface CitaSalaEspera {
  citaId: string;
  tipo: 'PROGRAMADA' | 'URGENCIA';
  estado: 'EN_SALA' | 'EN_ATENCION';
  mascota: { mascotaId: string; nombre: string; especie: string };
  alertas: { tipo: string; texto: string }[];
  tutorNombre: string;
  servicio: { servicioId: string; nombre: string } | null;
  veterinarioAsignado: Veterinario | null;
  atiende: Veterinario | null;
  llegadaEn: string | null;
  minutosEspera: number;
  version: number;
}

export type AccionSala = 'atender' | 'devolver-a-sala';

type ResultadoSala =
  | { estado: 'EN_ATENCION'; urlAtencion: string; version: number }
  | { estado: 'EN_SALA'; version: number };

export function consultarSala(sedeId: string) {
  return peticion<{ items: CitaSalaEspera[] }>('/api/sala-espera', { sedeId });
}

export function actualizarSala(
  sedeId: string,
  citaId: string,
  accion: AccionSala,
  version: number,
) {
  return peticion<ResultadoSala>(`/api/citas/${encodeURIComponent(citaId)}/${accion}`, {
    method: 'PATCH',
    sedeId,
    body: { version },
  });
}
