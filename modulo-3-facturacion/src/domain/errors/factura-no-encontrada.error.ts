// Feature M3-010
import { ErrorDominio } from './error-dominio';

export class FacturaNoEncontradaError extends ErrorDominio {
  constructor() {
    super('FACTURA_NO_ENCONTRADA', 404, 'La factura no existe en la clínica.');
  }
}
