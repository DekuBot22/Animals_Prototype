// Feature M1-010
import { ErrorDominio } from './error-dominio';

/** El lote no es de ese producto, no está en la sede o está vencido (según lo que informa M4). */
export class LoteNoValidoError extends ErrorDominio {
  constructor(
    mensaje: string = 'El lote no pertenece al producto, no está en la sede o está vencido.',
  ) {
    super('LOTE_NO_VALIDO', 409, mensaje);
  }
}
