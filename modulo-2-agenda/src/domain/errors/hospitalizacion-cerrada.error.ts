// Feature M2-014
import { ErrorDominio } from './error-dominio';

export class HospitalizacionCerradaError extends ErrorDominio {
  constructor() {
    super('HOSPITALIZACION_CERRADA', 409, 'La hospitalización ya tiene alta.');
  }
}
