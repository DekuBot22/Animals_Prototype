// Feature M2-012
import { ErrorDominio } from './error-dominio';

export class TamanoNoCompatibleError extends ErrorDominio {
  constructor() {
    super('TAMANO_NO_COMPATIBLE', 409, 'El tamaño de la mascota supera el máximo de la jaula.');
  }
}
