// Feature M1-010
import { ErrorDominio } from './error-dominio';

/** Una vacuna se registra siempre con la dosis del esquema que se aplica (FR-004, SC-001). */
export class DosisRequeridaError extends ErrorDominio {
  constructor(mensaje: string = 'Una vacuna necesita la dosis del esquema que se aplica.') {
    super('DOSIS_REQUERIDA', 400, mensaje);
  }
}
