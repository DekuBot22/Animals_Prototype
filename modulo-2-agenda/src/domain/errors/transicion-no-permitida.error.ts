// Feature M2-007
import { ErrorDominio } from './error-dominio';

export class TransicionNoPermitidaError extends ErrorDominio {
  constructor() {
    super('TRANSICION_NO_PERMITIDA', 409, 'El estado actual de la cita no permite esta acción.');
  }
}
