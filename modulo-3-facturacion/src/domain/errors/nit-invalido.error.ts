// Feature M3-001
import { ErrorDominio } from './error-dominio';

export class NitInvalidoError extends ErrorDominio {
  constructor() {
    super('NIT_INVALIDO', 400, 'El NIT o su dígito de verificación no son válidos.');
  }
}
