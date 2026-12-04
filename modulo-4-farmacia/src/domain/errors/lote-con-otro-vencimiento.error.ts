// Feature M4-003
import { ErrorDominio } from './error-dominio';

/** El código de lote ya existe en la sede para ese producto con otra fecha de vencimiento. */
export class LoteConOtroVencimientoError extends ErrorDominio {
  constructor(mensaje: string = 'Ese código de lote ya existe con otra fecha de vencimiento.') {
    super('LOTE_CON_OTRO_VENCIMIENTO', 409, mensaje);
  }
}
