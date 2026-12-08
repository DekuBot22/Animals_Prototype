// Feature M4-009
import { ErrorDominio } from './error-dominio';

/** El ítem no es de esta receta. */
export class ItemNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El ítem no pertenece a la receta.') {
    super('ITEM_NO_ENCONTRADO', 404, mensaje);
  }
}
