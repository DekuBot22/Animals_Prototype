// Feature M1-012
import { ErrorDominio } from './error-dominio';

/** La firma no es un PNG de hasta 200 KB (FR-001): falta, no es base64, no es PNG o pesa de más. */
export class FirmaInvalidaError extends ErrorDominio {
  constructor(mensaje: string = 'La firma debe ser un PNG de hasta 200 KB.') {
    super('FIRMA_INVALIDA', 400, mensaje);
  }
}
