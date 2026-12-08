// Feature M4-009
// Acceso a datos de `dispensacion_item` (una fila por ítem y lote entregados). Todo se filtra por
// `clinicaId`. Una línea no se edita ni se borra.
import type { LineaDispensada } from '../../../model/dispensacion/linea-dispensada';
import type { ContextoTransaccion } from '../transaccion.port';

export interface DispensacionItemRepositoryPort {
  /** Guarda las líneas de una dispensación recién creada, en el orden dado. */
  crear(lineas: readonly LineaDispensada[], tx: ContextoTransaccion): Promise<void>;
}

export const DISPENSACION_ITEM_REPOSITORY_PORT = Symbol('DISPENSACION_ITEM_REPOSITORY_PORT');
