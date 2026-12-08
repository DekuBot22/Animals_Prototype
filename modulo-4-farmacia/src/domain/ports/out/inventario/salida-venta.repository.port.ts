// Feature M4-010
// Acceso a datos de las salidas por venta de mostrador. Todo se filtra por `clinicaId`. No crea nada: la
// salida se escribe con `MovimientoInventarioRepositoryPort.mover` (único camino para cambiar existencias)
// y el lote técnico se busca con `SalidaAtencionRepositoryPort.buscarLoteTecnico` (M4-007).
import type { Lote } from '../../../model/inventario/lote';
import type { ContextoTransaccion } from '../transaccion.port';

export interface SalidaVentaRepositoryPort {
  /**
   * ¿La línea ya tiene movimientos? Clave natural de la idempotencia por línea:
   * `movimiento_inventario(clinica_id, origen_tipo = VENTA_MOSTRADOR, origen_linea_id)`.
   */
  existeSalidaDeLinea(
    clinicaId: string,
    lineaId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;

  /**
   * Lotes candidatos de un producto en la sede para repartir una venta: no técnicos, con existencia
   * mayor que 0 y no vencidos (vencen en `hoy` o después, `AAAA-MM-DD`). Solo sirve para saber QUÉ lotes
   * bloquear: el reparto se calcula después con las existencias que devuelve el candado.
   */
  listarLotesVigentesConExistencia(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    hoy: string,
    tx?: ContextoTransaccion,
  ): Promise<Lote[]>;
}

export const SALIDA_VENTA_REPOSITORY_PORT = Symbol('SALIDA_VENTA_REPOSITORY_PORT');

/**
 * Mismo contrato que `MovimientoInventarioRepositoryPort` (M4-003), pero con una violación permanente de la
 * base lanzada como `MovimientoNoRegistrableError`. Solo lo usa el servicio de M4-010.
 */
export const MOVIMIENTO_VENTA_REPOSITORY_PORT = Symbol('MOVIMIENTO_VENTA_REPOSITORY_PORT');
