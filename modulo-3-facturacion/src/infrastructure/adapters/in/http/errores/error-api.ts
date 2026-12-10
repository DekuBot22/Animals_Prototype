// Feature BASE
// Formato estándar de error (`ErrorApi`) del plan de plataforma.
import type { DetalleError } from '../../../../../domain/errors/error-dominio';

export interface ErrorApi extends Record<string, unknown> {
  codigoError: string;
  mensaje: string;
  /** Fecha-hora ISO 8601 con el offset de la clínica. */
  fecha: string;
  ruta: string;
  correlacionId: string;
  detalles?: DetalleError[];
}
