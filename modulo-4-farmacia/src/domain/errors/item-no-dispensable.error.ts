// Feature M4-009
import { ErrorDominio } from './error-dominio';

/** El ítem no está en el catálogo de la farmacia: se compra afuera. */
export class ItemNoDispensableError extends ErrorDominio {
  constructor(
    mensaje: string = 'El ítem no está en el catálogo de la farmacia (se compra afuera).',
  ) {
    super('ITEM_NO_DISPENSABLE', 409, mensaje);
  }
}
