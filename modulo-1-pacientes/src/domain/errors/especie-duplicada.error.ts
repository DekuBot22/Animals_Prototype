// Feature M1-001
import { ErrorDominio } from './error-dominio';

export class EspecieDuplicadaError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe una especie con ese código.') {
    super('ESPECIE_DUPLICADA', 409, mensaje);
  }
}
