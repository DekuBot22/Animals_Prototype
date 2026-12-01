// Feature M1-004
import { ErrorDominio } from './error-dominio';

/** La raza elegida es de otra especie (FR-003). */
export class RazaNoCorrespondeError extends ErrorDominio {
  constructor(mensaje: string = 'La raza no pertenece a la especie.') {
    super('RAZA_NO_CORRESPONDE', 400, mensaje);
  }
}
