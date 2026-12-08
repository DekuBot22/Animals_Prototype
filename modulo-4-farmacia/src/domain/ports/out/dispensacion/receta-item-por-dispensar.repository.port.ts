// Feature M4-008
// Acceso a datos de `receta_item_por_dispensar`. Todo se filtra por `clinicaId`.
import type { ItemPorDispensar } from '../../../model/dispensacion/receta-dispensar';
import type { ContextoTransaccion } from '../transaccion.port';

export interface RecetaItemPorDispensarRepositoryPort {
  /** Guarda los ítems de una receta recién creada, en el orden dado. */
  agregar(items: readonly ItemPorDispensar[], tx?: ContextoTransaccion): Promise<void>;
}

export const RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT = Symbol(
  'RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT',
);
