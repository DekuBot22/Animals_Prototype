// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class ContrasenaActualIncorrectaError extends ErrorDominio {
  constructor(mensaje: string = 'La contraseña actual no coincide.') {
    super('CONTRASENA_ACTUAL_INCORRECTA', 400, mensaje);
  }
}
