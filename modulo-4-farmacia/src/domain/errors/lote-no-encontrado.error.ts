// Feature M4-005
import { ErrorDominio } from './error-dominio';

/** El lote no existe en la sede activa (o no es del producto, o es de otra clínica). */
export class LoteNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El lote no existe en la sede.') {
    super('LOTE_NO_ENCONTRADO', 404, mensaje);
  }
}
