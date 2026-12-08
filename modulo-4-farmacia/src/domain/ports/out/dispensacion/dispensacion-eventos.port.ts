// Feature M4-009
// Publicación de `PRODUCTOS_DISPENSADOS`: el adaptador arma el sobre estándar (clínica, zona horaria y
// correlación de la petición) y lo escribe en `outbox_evento` dentro de la MISMA transacción de la
// dispensación (NFR-001: el aviso sale si y solo si la dispensación quedó guardada).
import type { ProductosDispensadosDatos } from '../../../model/dispensacion/productos-dispensados';
import type { ContextoTransaccion } from '../transaccion.port';

export interface DispensacionEventosPort {
  productosDispensados(
    datos: ProductosDispensadosDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const DISPENSACION_EVENTOS_PORT = Symbol('DISPENSACION_EVENTOS_PORT');
