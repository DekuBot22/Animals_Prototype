// Feature M0-001
// Política de contraseñas (FR-006): al menos 10 caracteres, una letra y un número.
import { ContrasenaDebilError } from '../../errors/contrasena-debil.error';

export const LONGITUD_MINIMA_CONTRASENA = 10;

export class ContrasenaPolicy {
  static cumple(contrasena: string): boolean {
    return (
      [...contrasena].length >= LONGITUD_MINIMA_CONTRASENA &&
      /\p{L}/u.test(contrasena) &&
      /\p{Nd}/u.test(contrasena)
    );
  }

  /** Lanza `CONTRASENA_DEBIL` si no cumple. */
  static asegurar(contrasena: string): void {
    if (!ContrasenaPolicy.cumple(contrasena)) throw new ContrasenaDebilError();
  }
}
