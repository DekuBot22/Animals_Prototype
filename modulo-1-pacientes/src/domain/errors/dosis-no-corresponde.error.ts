// Feature M1-010
import { ErrorDominio } from './error-dominio';

/** La dosis no está (activa) en el esquema de la especie de la mascota. */
export class DosisNoCorrespondeError extends ErrorDominio {
  constructor(mensaje: string = 'La dosis no pertenece al esquema de la especie de la mascota.') {
    super('DOSIS_NO_CORRESPONDE', 409, mensaje);
  }
}
