// Feature M4-003
import { ErrorDominio } from './error-dominio';

/** El lote no es del producto, no está en la sede (o clínica) indicada, o está vencido. */
export class LoteNoValidoError extends ErrorDominio {
  constructor(
    mensaje: string = 'El lote no pertenece al producto, no está en la sede o está vencido.',
  ) {
    super('LOTE_NO_VALIDO', 409, mensaje);
  }
}
