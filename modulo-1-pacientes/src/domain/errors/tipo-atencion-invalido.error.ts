// Feature M1-009
import { ErrorDominio } from './error-dominio';

/** La hospitalización de una evolución es obligatoria y no se admite en los demás tipos de atención. */
export class TipoAtencionInvalidoError extends ErrorDominio {
  constructor(
    mensaje: string = 'Una evolución debe indicar la hospitalización a la que pertenece, y las demás atenciones no pueden indicarla.',
  ) {
    super('TIPO_ATENCION_INVALIDO', 400, mensaje);
  }
}
