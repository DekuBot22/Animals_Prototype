// Feature M3-003
import { ErrorDominio } from './error-dominio';

export class FestivoDuplicadoError extends ErrorDominio {
  constructor() {
    super('FESTIVO_DUPLICADO', 409, 'Ya existe un festivo en esa fecha.');
  }
}
