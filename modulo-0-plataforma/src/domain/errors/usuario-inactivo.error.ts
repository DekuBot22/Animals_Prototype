// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class UsuarioInactivoError extends ErrorDominio {
  constructor(mensaje: string = 'El usuario está desactivado.') {
    super('USUARIO_INACTIVO', 401, mensaje);
  }
}
