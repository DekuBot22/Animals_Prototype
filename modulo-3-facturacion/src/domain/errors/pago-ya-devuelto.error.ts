// Feature M3-012
import { ErrorDominio } from './error-dominio';

export class PagoYaDevueltoError extends ErrorDominio {
  constructor() {
    super('PAGO_YA_DEVUELTO', 409, 'El pago ya fue devuelto.');
  }
}
