// Feature M3-010
import { ErrorDominio } from './error-dominio';

export class CargoNoEncontradoError extends ErrorDominio {
  constructor() {
    super('CARGO_NO_ENCONTRADO', 404, 'El cargo no existe en la clínica.');
  }
}
