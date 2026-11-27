// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class CredencialesInvalidasError extends ErrorDominio {
  constructor(mensaje: string = 'Correo o contraseña incorrectos (no se dice cuál de los dos).') {
    super('CREDENCIALES_INVALIDAS', 401, mensaje);
  }
}
