// Feature M3-011
import { ErrorDominio } from './error-dominio';

export class CajaNoAbiertaError extends ErrorDominio {
  constructor() {
    super('CAJA_NO_ABIERTA', 409, 'El usuario no tiene una caja abierta en la sede.');
  }
}
