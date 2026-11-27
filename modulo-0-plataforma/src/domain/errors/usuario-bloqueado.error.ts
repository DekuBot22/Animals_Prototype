// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class UsuarioBloqueadoError extends ErrorDominio {
  constructor(mensaje: string = 'Demasiados intentos fallidos; espere 15 minutos.') {
    super('USUARIO_BLOQUEADO', 401, mensaje);
  }
}
