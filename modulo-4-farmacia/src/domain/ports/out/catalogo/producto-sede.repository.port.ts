// Feature M4-002
// Acceso a datos del stock mínimo de cada producto por sede (`producto_sede`). Siempre con `clinicaId`.
import type { StockMinimo } from '../../../model/catalogo/stock-minimo';
import type { ContextoTransaccion } from '../transaccion.port';

export interface ProductoSedeRepositoryPort {
  /** Los mínimos de cada producto (clave = `productoId`); los productos sin mínimos no aparecen. */
  listarDe(
    clinicaId: string,
    productoIds: string[],
    tx?: ContextoTransaccion,
  ): Promise<Map<string, StockMinimo[]>>;

  /** Define (inserta o actualiza) el mínimo de cada sede enviada; las demás sedes no se tocan. */
  definir(
    clinicaId: string,
    productoId: string,
    minimos: StockMinimo[],
    tx?: ContextoTransaccion,
  ): Promise<void>;
}

export const PRODUCTO_SEDE_REPOSITORY_PORT = Symbol('PRODUCTO_SEDE_REPOSITORY_PORT');
