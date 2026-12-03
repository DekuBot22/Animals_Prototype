// Feature M1-011
import { ErrorDominio } from './error-dominio';

/** La receta que se emite necesita al menos un medicamento (FR-001, escenario «Receta vacía»). */
export class RecetaSinItemsError extends ErrorDominio {
  constructor(mensaje: string = 'La receta necesita al menos un medicamento.') {
    super('RECETA_SIN_ITEMS', 400, mensaje);
  }
}
