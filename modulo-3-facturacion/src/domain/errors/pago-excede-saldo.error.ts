// Feature M3-012
import { ErrorDominio } from './error-dominio';

export class PagoExcedeSaldoError extends ErrorDominio {
  constructor() {
    super('PAGO_EXCEDE_SALDO', 409, 'El pago supera el saldo de la factura.');
  }
}
