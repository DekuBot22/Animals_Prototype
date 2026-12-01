// Feature M0-003
import { ErrorDominio } from './error-dominio';

export class UsuarioSinSedesError extends ErrorDominio {
  constructor(mensaje: string = 'El usuario quedaría sin ninguna sede activa.') {
    super('USUARIO_SIN_SEDES', 409, mensaje);
  }
}
