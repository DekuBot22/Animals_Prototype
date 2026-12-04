// Feature M4-003
import { ErrorDominio } from './error-dominio';

/** La entrada no existe en la clínica, es de una sede que el usuario no tiene o el id no es un uuid. */
export class EntradaNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La entrada no existe en la clínica.') {
    super('ENTRADA_NO_ENCONTRADA', 404, mensaje);
  }
}
