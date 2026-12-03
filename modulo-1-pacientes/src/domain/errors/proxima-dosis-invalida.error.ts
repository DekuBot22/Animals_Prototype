// Feature M1-010
import { ErrorDominio } from './error-dominio';

/** La próxima dosis editada debe ser una fecha posterior a hoy (día local de la clínica). */
export class ProximaDosisInvalidaError extends ErrorDominio {
  constructor(mensaje: string = 'La próxima dosis debe ser posterior a hoy.') {
    super('PROXIMA_DOSIS_INVALIDA', 400, mensaje);
  }
}
