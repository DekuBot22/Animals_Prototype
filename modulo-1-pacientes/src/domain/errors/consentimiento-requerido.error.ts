// Feature M1-012
import { ErrorDominio } from './error-dominio';

/** La atención tiene un servicio que requiere consentimiento y todavía no hay ninguno firmado (FR-002). */
export class ConsentimientoRequeridoError extends ErrorDominio {
  constructor(mensaje: string = 'Un servicio de la atención requiere consentimiento firmado.') {
    super('CONSENTIMIENTO_REQUERIDO', 409, mensaje);
  }
}
