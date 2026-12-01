// Feature M1-001
import { ErrorDominio } from './error-dominio';

export class RazaDuplicadaError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe esa raza para la especie.') {
    super('RAZA_DUPLICADA', 409, mensaje);
  }
}
