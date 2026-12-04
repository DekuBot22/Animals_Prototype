// Feature M4-003
// Acceso a datos de los lotes. Todo se filtra por `clinicaId`. Un lote nunca se borra.
import type { Lote } from '../../../model/inventario/lote';
import type { ContextoTransaccion } from '../transaccion.port';

export interface LoteRepositoryPort {
  /**
   * Devuelve el lote de (clínica, sede, producto, código); si no existe, lo crea con `lote` (sin
   * existencia). Es idempotente y no falla si dos personas lo crean a la vez: gana uno y el otro lee
   * el ya creado (`INSERT … ON CONFLICT DO NOTHING` y lectura). El llamador compara el vencimiento
   * del resultado con el que pidió.
   */
  asegurar(lote: Lote, tx?: ContextoTransaccion): Promise<Lote>;
}

export const LOTE_REPOSITORY_PORT = Symbol('LOTE_REPOSITORY_PORT');
