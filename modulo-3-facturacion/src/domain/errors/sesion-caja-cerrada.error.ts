// Feature M3-011
import { ErrorDominio } from './error-dominio';

export class SesionCajaCerradaError extends ErrorDominio {
  constructor() {
    super('SESION_CAJA_CERRADA', 409, 'La sesión de caja ya está cerrada.');
  }
}
