// Feature M1-009
import { ErrorDominio } from './error-dominio';

/** Una cita solo puede tener una atención. */
export class CitaYaTieneAtencionError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe una atención para esa cita.') {
    super('CITA_YA_TIENE_ATENCION', 409, mensaje);
  }
}
