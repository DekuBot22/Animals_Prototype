// Feature M3-003
import { ErrorDominio } from './error-dominio';

export class FestivoNoEncontradoError extends ErrorDominio {
  constructor() {
    super('FESTIVO_NO_ENCONTRADO', 404, 'El festivo no existe.');
  }
}
