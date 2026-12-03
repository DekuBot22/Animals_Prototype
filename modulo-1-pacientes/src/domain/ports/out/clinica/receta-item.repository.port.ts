// Feature M1-011
// Acceso a datos de los ítems de receta (tabla `receta_item`). Siempre por `clinicaId`. Los ítems de
// una receta en borrador se reemplazan completos; los de una emitida no se tocan.
import type { ItemReceta } from '../../../model/clinica/item-receta';
import type { ContextoTransaccion } from '../transaccion.port';

export interface RecetaItemRepositoryPort {
  /** Los ítems de la receta, en el orden en que se escribieron. */
  listarPorReceta(
    clinicaId: string,
    recetaId: string,
    tx?: ContextoTransaccion,
  ): Promise<ItemReceta[]>;

  /** Reemplaza todos los ítems de la receta por `items` (en la misma transacción que la receta). */
  reemplazar(
    clinicaId: string,
    recetaId: string,
    items: readonly ItemReceta[],
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const RECETA_ITEM_REPOSITORY_PORT = Symbol('RECETA_ITEM_REPOSITORY_PORT');
