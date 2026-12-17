// Feature M3-013
import { peticion } from './http';
import type { Pagina } from './facturas';

export type EstadoTransmision = 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA' | 'FALLIDA';

export interface TransmisionDeFactura {
  estado: EstadoTransmision | 'NO_APLICA';
  cufe: string | null;
  intentos: number;
  proximoIntentoEn: string | null;
  mensajes: string[];
}

export interface TransmisionResumen {
  transmisionId: string;
  tipoDocumento: string;
  documentoId: string;
  numero: string;
  estado: EstadoTransmision;
  intentos: number;
  proximoIntentoEn: string | null;
  mensajes: string[];
  creadaEn: string;
  aceptadaEn: string | null;
}

export interface FiltroTransmisiones {
  estado: string;
  desde: string;
  hasta: string;
}

// Ninguna de estas operaciones usa la sede activa.
export function obtenerTransmision(facturaId: string) {
  return peticion<TransmisionDeFactura>('/api/facturas/' + facturaId + '/transmision');
}
export function listarTransmisiones(filtro: FiltroTransmisiones, pagina: number) {
  return peticion<Pagina<TransmisionResumen>>('/api/transmisiones', {
    consulta: { ...filtro, pagina },
  });
}
export function reintentarTransmision(transmisionId: string) {
  return peticion<void>('/api/transmisiones/' + transmisionId + '/reintentar', {
    method: 'POST',
  });
}
