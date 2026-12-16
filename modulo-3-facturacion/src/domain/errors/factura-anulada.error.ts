// Feature M3-012
import { ErrorDominio } from './error-dominio';

export class FacturaAnuladaError extends ErrorDominio {
  constructor() {
    super('FACTURA_ANULADA', 409, 'La factura está anulada.');
  }
}
