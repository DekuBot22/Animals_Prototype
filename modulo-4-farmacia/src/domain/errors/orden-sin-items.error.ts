// Feature M4-012
import { ErrorDominio } from './error-dominio';

export class OrdenSinItemsError extends ErrorDominio {
  constructor() {
    super('ORDEN_SIN_ITEMS', 400, 'La orden necesita al menos un producto.');
  }
}
