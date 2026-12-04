// Feature M4-002
// ¿El producto ya tiene movimientos de inventario (entradas, salidas, ajustes)? Con movimientos no se
// cambia el manejo de lote ni la unidad (caso límite 2). Los movimientos nacen en M4-003: hasta
// entonces el adaptador responde que no hay ninguno.
import type { ContextoTransaccion } from '../transaccion.port';

export interface MovimientosProductoPort {
  tieneMovimientos(
    clinicaId: string,
    productoId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;
}

export const MOVIMIENTOS_PRODUCTO_PORT = Symbol('MOVIMIENTOS_PRODUCTO_PORT');
