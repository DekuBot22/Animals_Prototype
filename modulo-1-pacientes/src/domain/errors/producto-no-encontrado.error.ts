// Feature M1-008
import { ErrorDominio } from './error-dominio';

/** Farmacia (M4) respondió que el producto no existe: es un resultado de negocio, no una falla. */
export class ProductoNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El producto no existe en Farmacia.') {
    super('PRODUCTO_NO_ENCONTRADO', 404, mensaje);
  }
}
