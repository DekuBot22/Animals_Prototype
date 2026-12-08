// Feature M4-012
import { ErrorDominio } from './error-dominio';

export class ProductoNoEstaEnLaOrdenError extends ErrorDominio {
  constructor() {
    super('PRODUCTO_NO_ESTA_EN_LA_ORDEN', 409, 'El producto recibido no está en la orden.');
  }
}
