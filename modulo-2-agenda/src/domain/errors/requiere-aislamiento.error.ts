// Feature M2-012
import { ErrorDominio } from './error-dominio';

export class RequiereAislamientoError extends ErrorDominio {
  constructor() {
    super('REQUIERE_AISLAMIENTO', 409, 'Un caso infeccioso solo va a jaulas de aislamiento.');
  }
}
