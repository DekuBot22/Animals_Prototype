// Feature M4-009
import { ErrorDominio } from './error-dominio';

/** La receta no existe (o es de otra clínica). */
export class RecetaNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La receta no existe.') {
    super('RECETA_NO_ENCONTRADA', 404, mensaje);
  }
}
