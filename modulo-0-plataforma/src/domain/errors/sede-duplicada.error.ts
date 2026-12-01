// Feature M0-003
import { ErrorDominio } from './error-dominio';

export class SedeDuplicadaError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe una sede con ese nombre.') {
    super('SEDE_DUPLICADA', 409, mensaje);
  }
}
