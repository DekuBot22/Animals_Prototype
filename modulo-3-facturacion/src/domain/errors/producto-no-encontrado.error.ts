// Feature M3-007
import { ErrorDominio } from './error-dominio';

export class ProductoNoEncontradoError extends ErrorDominio {
  constructor() {
    super('PRODUCTO_NO_ENCONTRADO', 404, 'El producto no existe en Farmacia.');
  }
}
