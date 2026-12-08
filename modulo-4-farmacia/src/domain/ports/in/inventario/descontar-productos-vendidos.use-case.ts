// Feature M4-010
// Caso de uso «Descontar productos vendidos»: reacciona a `VENTA_MOSTRADOR_REGISTRADA`. Lo llama el
// consumidor dentro de la transacción del inbox (`evento_procesado`), por eso recibe `tx`: si algo
// falla, no queda nada del aviso y el aviso se puede reprocesar entero.
import type { ContextoTransaccion } from '../../out/transaccion.port';

export interface ResultadoDeVenta {
  ventaId: string;
  /** Líneas repartidas ahora. */
  lineasDescontadas: number;
  /** Líneas que ya tenían movimientos (reenvío): no se vuelven a repartir. */
  lineasYaRegistradas: number;
  /** Lotes que quedaron con existencia negativa después de esta venta. */
  lotesNegativos: string[];
}

export interface DescontarProductosVendidosUseCase {
  /**
   * `datos` es el campo `datos` de `VENTA_MOSTRADOR_REGISTRADA`; `zonaHoraria` es la de la clínica (del
   * sobre): con ella se decide qué lotes están vencidos el día de la venta. Errores: `DATOS_INVALIDOS`
   * (forma) y `PRODUCTO_NO_ENCONTRADO`: ninguno escribe nada.
   */
  descontar(
    clinicaId: string,
    zonaHoraria: string,
    datos: unknown,
    tx: ContextoTransaccion,
  ): Promise<ResultadoDeVenta>;
}

export const DESCONTAR_PRODUCTOS_VENDIDOS_USE_CASE = Symbol(
  'DESCONTAR_PRODUCTOS_VENDIDOS_USE_CASE',
);
