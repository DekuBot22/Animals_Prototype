// Feature M3-011
import { ErrorDominio } from './error-dominio';

export class CajaYaAbiertaError extends ErrorDominio {
  constructor() {
    super('CAJA_YA_ABIERTA', 409, 'El usuario ya tiene una caja abierta.');
  }
}
