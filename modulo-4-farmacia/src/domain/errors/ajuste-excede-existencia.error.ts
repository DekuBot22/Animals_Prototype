// Feature M4-005
import { ErrorDominio } from './error-dominio';

/** Un ajuste negativo dejaría el lote por debajo de cero (FR-003). */
export class AjusteExcedeExistenciaError extends ErrorDominio {
  constructor(mensaje: string = 'Un ajuste negativo no puede dejar el lote por debajo de cero.') {
    super('AJUSTE_EXCEDE_EXISTENCIA', 409, mensaje);
  }
}
