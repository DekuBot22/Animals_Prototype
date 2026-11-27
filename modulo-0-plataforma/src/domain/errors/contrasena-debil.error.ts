// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class ContrasenaDebilError extends ErrorDominio {
  constructor(
    mensaje: string = 'La contraseña debe tener al menos 10 caracteres, una letra y un número.',
  ) {
    super('CONTRASENA_DEBIL', 400, mensaje);
  }
}
