// Feature M0-004
import { ErrorDominio } from './error-dominio';

export class UsuarioNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El usuario no existe en la clínica.') {
    super('USUARIO_NO_ENCONTRADO', 404, mensaje);
  }
}
