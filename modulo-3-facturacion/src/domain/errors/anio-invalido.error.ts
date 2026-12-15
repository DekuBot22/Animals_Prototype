// Feature M3-003
import { ErrorDominio } from './error-dominio';

export class AnioInvalidoError extends ErrorDominio {
  constructor() {
    super('ANIO_INVALIDO', 400, 'El año debe estar entre 2020 y 2100.');
  }
}
