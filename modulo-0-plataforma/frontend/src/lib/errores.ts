// Feature M0-001
import { ErrorApi } from '../api/http';

// DATOS_INVALIDOS trae `detalles: [{ campo, problema }]`: se muestran junto a cada campo.
export function erroresPorCampo(error: unknown): Record<string, string> {
  const resultado: Record<string, string> = {};
  if (error instanceof ErrorApi) {
    for (const detalle of error.detalles) {
      if (!(detalle.campo in resultado)) resultado[detalle.campo] = detalle.problema;
    }
  }
  return resultado;
}
