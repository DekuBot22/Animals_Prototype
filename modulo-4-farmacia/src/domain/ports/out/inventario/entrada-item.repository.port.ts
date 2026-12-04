// Feature M4-003
// Acceso a datos de los ítems de entrada. Todo se filtra por `clinicaId`. Solo se agrega y se lee.
import type { EntradaItem, ItemDeEntradaLeido } from '../../../model/inventario/entrada-mercancia';
import type { ContextoTransaccion } from '../transaccion.port';

export interface EntradaItemRepositoryPort {
  crear(item: EntradaItem, tx?: ContextoTransaccion): Promise<void>;

  /** Ítems de las entradas dadas, con el código y el vencimiento de su lote; orden: entrada, `orden`. */
  listarDe(
    clinicaId: string,
    entradaIds: string[],
    tx?: ContextoTransaccion,
  ): Promise<Map<string, ItemDeEntradaLeido[]>>;
}

export const ENTRADA_ITEM_REPOSITORY_PORT = Symbol('ENTRADA_ITEM_REPOSITORY_PORT');
