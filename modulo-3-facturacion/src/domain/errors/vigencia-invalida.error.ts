// Feature M3-001
import { ErrorDominio } from './error-dominio';

export class VigenciaInvalidaError extends ErrorDominio {
  constructor() {
    super('VIGENCIA_INVALIDA', 400, 'La vigencia de una tarifa no puede empezar en el pasado.');
  }
}
