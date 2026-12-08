// Feature M4-005
// Acceso a datos de los ajustes de inventario. Todo se filtra por `clinicaId`. Un ajuste no se edita
// ni se borra: el puerto solo ofrece `crear`.
import type { AjusteInventario } from '../../../model/inventario/ajuste-inventario';
import type { Lote } from '../../../model/inventario/lote';
import type { ContextoTransaccion } from '../transaccion.port';

export interface AjusteInventarioRepositoryPort {
  /**
   * Toma el lote de la clínica, sede y producto dados y lo deja bloqueado hasta que termine la
   * transacción (otro ajuste del mismo lote espera), y devuelve su existencia ya actualizada. Así la
   * regla «un ajuste negativo no deja el lote por debajo de cero» se comprueba sobre el saldo real
   * aunque dos personas ajusten a la vez. `null` si el lote no existe en esa clínica, sede y producto.
   * Debe llamarse dentro de una transacción.
   */
  bloquearLote(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
    tx?: ContextoTransaccion,
  ): Promise<Lote | null>;

  crear(ajuste: AjusteInventario, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Todos los lotes del producto en la sede, también los que están en 0 (a diferencia de la consulta
   * de existencias de M4-004): un conteo físico puede encontrar mercancía en un lote que el sistema
   * tiene en 0. Orden: vencimiento (sin vencimiento al final) y código.
   */
  listarLotesDeProducto(clinicaId: string, sedeId: string, productoId: string): Promise<Lote[]>;
}

export const AJUSTE_INVENTARIO_REPOSITORY_PORT = Symbol('AJUSTE_INVENTARIO_REPOSITORY_PORT');
