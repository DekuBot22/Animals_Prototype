// Feature M2-008
import { ErrorDominio } from './error-dominio';

export class CitaNoEsDeHoyError extends ErrorDominio {
  constructor() {
    super('CITA_NO_ES_DE_HOY', 409, 'Solo se registra la llegada de citas de hoy.');
  }
}
