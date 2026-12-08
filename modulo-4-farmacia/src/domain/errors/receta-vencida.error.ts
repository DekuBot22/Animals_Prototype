// Feature M4-009
import { ErrorDominio } from './error-dominio';

/** La receta venció: su fecha de vencimiento es anterior a hoy. */
export class RecetaVencidaError extends ErrorDominio {
  constructor(mensaje: string = 'La receta venció; el veterinario debe emitir una nueva.') {
    super('RECETA_VENCIDA', 409, mensaje);
  }
}
