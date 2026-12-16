// Feature M3-012
import { ErrorDominio } from './error-dominio';

export class EfectivoInsuficienteError extends ErrorDominio {
  constructor() {
    super('EFECTIVO_INSUFICIENTE', 400, 'El efectivo recibido es menor que el valor del pago.');
  }
}
