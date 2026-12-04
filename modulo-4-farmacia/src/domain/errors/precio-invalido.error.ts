// Feature M4-002
import { ErrorDominio } from './error-dominio';

/** El precio no es un decimal >= 0 con máximo 2 decimales. */
export class PrecioInvalidoError extends ErrorDominio {
  constructor(mensaje: string = 'El precio debe ser un decimal >= 0 con máximo 2 decimales.') {
    super('PRECIO_INVALIDO', 400, mensaje);
  }
}
