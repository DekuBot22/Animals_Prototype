// Feature M3-008
import { ErrorDominio } from './error-dominio';
export class VentaSinItemsError extends ErrorDominio {
  constructor() {
    super('VENTA_SIN_ITEMS', 400, 'La venta necesita al menos un producto.');
  }
}
