// Feature M3-012
import { ErrorDominio } from './error-dominio';

export class PagoNoEncontradoError extends ErrorDominio {
  constructor() {
    super('PAGO_NO_ENCONTRADO', 404, 'El pago no existe.');
  }
}
