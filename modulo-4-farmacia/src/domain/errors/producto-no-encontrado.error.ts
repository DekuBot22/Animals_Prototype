// Feature M4-002
import { ErrorDominio } from './error-dominio';

/** El producto no existe en la clínica o está archivado. */
export class ProductoNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El producto no existe en la clínica o está archivado.') {
    super('PRODUCTO_NO_ENCONTRADO', 404, mensaje);
  }
}
