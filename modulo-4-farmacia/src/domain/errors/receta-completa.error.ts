// Feature M4-009
import { ErrorDominio } from './error-dominio';

/** La receta ya se entregó completa: no queda nada por dispensar. */
export class RecetaCompletaError extends ErrorDominio {
  constructor(mensaje: string = 'La receta ya se dispensó completa.') {
    super('RECETA_COMPLETA', 409, mensaje);
  }
}
