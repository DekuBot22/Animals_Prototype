// Feature M2-006
import { ErrorDominio } from './error-dominio';

export class CitaNoEncontradaError extends ErrorDominio {
  constructor() {
    super('CITA_NO_ENCONTRADA', 404, 'La cita no existe en la clínica.');
  }
}
