// Feature M1-011
import { ErrorDominio } from './error-dominio';

/** La receta no existe en la clínica (o todavía es un borrador, que no se imprime). */
export class RecetaNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La receta no existe.') {
    super('RECETA_NO_ENCONTRADA', 404, mensaje);
  }
}
