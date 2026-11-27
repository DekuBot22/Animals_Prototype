// Feature M0-002
import { ErrorDominio } from './error-dominio';

export class EmailDuplicadoError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe un usuario con ese correo.') {
    super('EMAIL_DUPLICADO', 409, mensaje);
  }
}
