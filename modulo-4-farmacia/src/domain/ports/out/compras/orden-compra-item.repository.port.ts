// Feature M4-012
import type { ItemDeOrden } from '../../../model/compras/orden-compra';
import type { ContextoTransaccion } from '../transaccion.port';

export interface OrdenCompraItemRepositoryPort {
  reemplazar(
    clinicaId: string,
    ordenId: string,
    items: readonly ItemDeOrden[],
    tx: ContextoTransaccion,
  ): Promise<void>;
  acumular(
    clinicaId: string,
    ordenId: string,
    cantidades: ReadonlyMap<string, string>,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const ORDEN_COMPRA_ITEM_REPOSITORY_PORT = Symbol('ORDEN_COMPRA_ITEM_REPOSITORY_PORT');
