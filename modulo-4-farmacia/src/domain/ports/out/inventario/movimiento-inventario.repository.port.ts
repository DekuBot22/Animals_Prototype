// Feature M4-003
// Único camino para cambiar la existencia de un lote (T019): entradas, salidas y ajustes del módulo
// pasan por `mover`, que cambia la cantidad del lote y escribe el movimiento del kardex juntos.
import type { OrigenMovimiento } from '../../../model/inventario/movimiento-inventario';
import type { ContextoTransaccion } from '../transaccion.port';

export interface ResultadoDeMovimiento {
  movimientoId: string;
  /** Saldo del lote después del movimiento (texto decimal, 2 decimales). */
  saldoLote: string;
}

export interface MovimientoInventarioRepositoryPort {
  /**
   * Suma `cantidadConSigno` (texto decimal, distinto de 0) a la existencia del lote
   * (`cantidad = cantidad + n`, sin leer antes: no se pierden cantidades con dos personas a la vez)
   * y registra el movimiento con el saldo devuelto. El lote debe ser de la clínica, la sede y el
   * producto dados: si no, lanza `LOTE_NO_VALIDO` sin escribir nada. Debe llamarse dentro de una
   * transacción.
   */
  mover(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
    cantidadConSigno: string,
    origen: OrigenMovimiento,
    tx?: ContextoTransaccion,
  ): Promise<ResultadoDeMovimiento>;
}

export const MOVIMIENTO_INVENTARIO_REPOSITORY_PORT = Symbol(
  'MOVIMIENTO_INVENTARIO_REPOSITORY_PORT',
);
