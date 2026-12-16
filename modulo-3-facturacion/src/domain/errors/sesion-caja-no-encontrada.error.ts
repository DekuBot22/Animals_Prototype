// Feature M3-011
import { ErrorDominio } from './error-dominio';

export class SesionCajaNoEncontradaError extends ErrorDominio {
  constructor() {
    super('SESION_CAJA_NO_ENCONTRADA', 404, 'La sesión de caja no existe.');
  }
}
