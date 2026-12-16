// Feature M3-010
import { ErrorDominio } from './error-dominio';

export class CargoNoPendienteError extends ErrorDominio {
  constructor() {
    super('CARGO_NO_PENDIENTE', 409, 'El cargo ya se facturó o se descartó.');
  }
}
