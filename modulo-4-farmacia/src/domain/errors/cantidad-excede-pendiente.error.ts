// Feature M4-009
import { ErrorDominio } from './error-dominio';

/** Lo que se entrega de un ítem supera lo que tiene pendiente. */
export class CantidadExcedePendienteError extends ErrorDominio {
  constructor(mensaje: string = 'La cantidad supera lo pendiente por dispensar.') {
    super('CANTIDAD_EXCEDE_PENDIENTE', 409, mensaje);
  }
}
