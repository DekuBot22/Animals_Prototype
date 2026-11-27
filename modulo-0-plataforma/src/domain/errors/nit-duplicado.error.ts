// Feature M0-002
import { ErrorDominio } from './error-dominio';

export class NitDuplicadoError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe una clínica con ese NIT.') {
    super('NIT_DUPLICADO', 409, mensaje);
  }
}
