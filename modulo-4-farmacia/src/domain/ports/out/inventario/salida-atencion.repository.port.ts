// Feature M4-007
// Acceso a datos de las salidas por atención. Todo se filtra por `clinicaId`. No crea nada: la salida
// se escribe con `MovimientoInventarioRepositoryPort.mover` (único camino para cambiar existencias).
import type { Lote } from '../../../model/inventario/lote';
import type { ContextoTransaccion } from '../transaccion.port';

export interface SalidaAtencionRepositoryPort {
  /**
   * ¿Ya hay una salida por atención para esa línea? Clave natural de la idempotencia por línea:
   * `movimiento_inventario(clinica_id, origen_tipo = ATENCION, origen_linea_id)`.
   */
  existeSalidaDeLinea(
    clinicaId: string,
    lineaId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;

  /** Lote técnico `SIN-LOTE` del producto en la sede; `null` si todavía no tiene (nunca tuvo entradas). */
  buscarLoteTecnico(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    tx?: ContextoTransaccion,
  ): Promise<Lote | null>;
}

export const SALIDA_ATENCION_REPOSITORY_PORT = Symbol('SALIDA_ATENCION_REPOSITORY_PORT');
