// Feature M1-001
import { ErrorDominio } from './error-dominio';

export class DosisDuplicadaError extends ErrorDominio {
  constructor(mensaje: string = 'Dos dosis del esquema tienen el mismo código.') {
    super('DOSIS_DUPLICADA', 409, mensaje);
  }
}
