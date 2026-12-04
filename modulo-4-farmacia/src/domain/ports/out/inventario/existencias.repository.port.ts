// Feature M4-004
// Acceso de lectura a las existencias de una sede: productos activos con sus lotes y su stock mínimo
// en esa sede. Siempre con `clinicaId`; un producto archivado no se lista.
import type { Categoria } from '../../../model/catalogo/producto';
import type { Lote } from '../../../model/inventario/lote';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';

export interface FiltroDeExistencias {
  /** Texto en el código, el nombre o la presentación (sin distinguir mayúsculas). */
  q?: string;
  categoria?: Categoria;
}

export interface ProductoConLotes {
  productoId: string;
  codigo: string;
  nombre: string;
  unidad: string;
  /** Mínimo de la sede (texto decimal); `0.00` si no se ha definido. */
  stockMinimo: string;
  /** Los lotes de la sede con existencia distinta de 0 (vencidos incluidos). */
  lotes: Lote[];
}

export interface ExistenciasRepositoryPort {
  /** Orden: nombre, id. */
  listar(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeExistencias,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ProductoConLotes>>;

  /** Todos los que cumplen el filtro (para el filtro «bajo el mínimo», que depende de la fecha). */
  listarTodos(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeExistencias,
  ): Promise<ProductoConLotes[]>;
}

export const EXISTENCIAS_REPOSITORY_PORT = Symbol('EXISTENCIAS_REPOSITORY_PORT');
