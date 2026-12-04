// Feature M4-003
import { ErrorDominio, type DetalleError } from './error-dominio';

/** La cantidad de un ítem no es un texto decimal mayor que 0 con máximo 2 decimales. */
export class CantidadInvalidaError extends ErrorDominio {
  constructor(
    detalles: DetalleError[] = [],
    mensaje: string = 'La cantidad debe ser > 0 con máximo 2 decimales.',
  ) {
    super('CANTIDAD_INVALIDA', 400, mensaje, detalles);
  }
}
