// Feature M4-003
import { ErrorDominio } from './error-dominio';

/** La fecha de vencimiento del lote ya pasó (día local de la clínica). */
export class LoteVencidoError extends ErrorDominio {
  constructor(mensaje: string = 'El lote está vencido.') {
    super('LOTE_VENCIDO', 409, mensaje);
  }
}
