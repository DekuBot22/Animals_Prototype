// Feature M4-007
// Caso de uso «Descontar insumos aplicados»: reacciona a `ATENCION_FINALIZADA`. Lo llama el consumidor
// dentro de la transacción del inbox (`evento_procesado`), por eso recibe `tx`: si falla una línea,
// no queda nada del aviso y el aviso se puede reprocesar entero.
import type { ContextoTransaccion } from '../../out/transaccion.port';

export interface ResultadoDeDescuento {
  atencionId: string;
  /** Salidas registradas ahora. */
  descontadas: number;
  /** Líneas que ya tenían su salida (reenvío): no se descuentan otra vez. */
  yaRegistradas: number;
  /** Lotes que quedaron con existencia negativa después de esta atención. */
  lotesNegativos: string[];
}

export interface DescontarInsumosAplicadosUseCase {
  /**
   * `datos` es el campo `datos` de `ATENCION_FINALIZADA`. Errores: `DATOS_INVALIDOS` (forma),
   * `PRODUCTO_NO_ENCONTRADO`, `LOTE_OBLIGATORIO` (producto con lote y `loteId` nulo) y
   * `LOTE_NO_VALIDO` (lote de otro producto, otra sede, inexistente o sin lote técnico): ninguno
   * escribe nada.
   */
  descontar(
    clinicaId: string,
    datos: unknown,
    tx: ContextoTransaccion,
  ): Promise<ResultadoDeDescuento>;
}

export const DESCONTAR_INSUMOS_APLICADOS_USE_CASE = Symbol('DESCONTAR_INSUMOS_APLICADOS_USE_CASE');
