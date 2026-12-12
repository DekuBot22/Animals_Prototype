// Feature M2-008
import { peticion } from './http';

export type AccionRecepcion = 'llegada' | 'inasistencia';

type ResultadoRecepcion =
  | { estado: 'EN_SALA'; llegadaEn: string; version: number }
  | { estado: 'NO_ASISTIO'; version: number };

export function actualizarRecepcion(
  sedeId: string,
  citaId: string,
  accion: AccionRecepcion,
  version: number,
) {
  return peticion<ResultadoRecepcion>(`/api/citas/${encodeURIComponent(citaId)}/${accion}`, {
    method: 'PATCH',
    sedeId,
    body: { version },
  });
}
