// Feature M2-014
import { ErrorDominio } from './error-dominio';

export class MismaJaulaError extends ErrorDominio {
  constructor() {
    super('MISMA_JAULA', 409, 'El paciente ya está en esa jaula.');
  }
}
