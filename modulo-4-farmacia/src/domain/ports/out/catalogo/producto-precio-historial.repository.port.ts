// Feature M4-002
// Acceso a datos del historial de precios y de categoría de impuesto (FR-003, SC-001). Solo se
// agrega: no hay operación de cambio ni de borrado. Siempre con `clinicaId`.
import type { CambioDePrecio } from '../../../model/catalogo/producto';
import type { ContextoTransaccion } from '../transaccion.port';

export interface ProductoPrecioHistorialRepositoryPort {
  registrar(cambio: CambioDePrecio, tx?: ContextoTransaccion): Promise<void>;

  /** Del más reciente al más antiguo (`cambiadoEn`, id). */
  listar(
    clinicaId: string,
    productoId: string,
    tx?: ContextoTransaccion,
  ): Promise<CambioDePrecio[]>;
}

export const PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT = Symbol(
  'PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT',
);
