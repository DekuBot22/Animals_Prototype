// Feature M4-002
import { ErrorDominio } from './error-dominio';

/** Cambiar el manejo de lote o la unidad de un producto con movimientos. */
export class CambioNoPermitidoError extends ErrorDominio {
  constructor(
    mensaje: string = 'No se puede cambiar el manejo de lote ni la unidad de un producto con movimientos.',
  ) {
    super('CAMBIO_NO_PERMITIDO', 409, mensaje);
  }
}
