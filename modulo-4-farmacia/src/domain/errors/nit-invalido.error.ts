// Feature M4-001
import { ErrorDominio } from './error-dominio';

/** El NIT no tiene el formato esperado o su dígito de verificación no coincide (módulo 11). */
export class NitInvalidoError extends ErrorDominio {
  constructor(mensaje: string = 'El NIT o su dígito de verificación no son válidos.') {
    super('NIT_INVALIDO', 400, mensaje);
  }
}
