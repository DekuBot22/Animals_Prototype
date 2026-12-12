// Feature M2-013
import { ErrorDominio } from './error-dominio';

export class HospitalizacionNoEncontradaError extends ErrorDominio {
  constructor() {
    super('HOSPITALIZACION_NO_ENCONTRADA', 404, 'La hospitalización no existe en la clínica.');
  }
}
