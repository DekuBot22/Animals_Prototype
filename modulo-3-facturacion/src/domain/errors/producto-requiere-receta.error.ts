// Feature M3-008
import { ErrorDominio } from './error-dominio';
export class ProductoRequiereRecetaError extends ErrorDominio {
  constructor() {
    super('PRODUCTO_REQUIERE_RECETA', 409, 'El producto requiere receta: se entrega por Farmacia.');
  }
}
