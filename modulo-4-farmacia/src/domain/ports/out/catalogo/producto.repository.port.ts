// Feature M4-002
// Acceso a datos de los productos. Todo se filtra por `clinicaId`: un producto de otra clínica no
// existe para quien pregunta. Nada se borra: no hay operación de borrado (se archiva).
import type { Categoria, Producto } from '../../../model/catalogo/producto';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface FiltroDeProductos {
  /** Texto en el código, el nombre o la presentación (sin distinguir mayúsculas). */
  q?: string;
  categoria?: Categoria;
  /** Por defecto solo los activos. */
  incluirArchivados?: boolean;
}

export interface ProductoRepositoryPort {
  /** Orden: nombre, id. */
  listar(
    clinicaId: string,
    filtro: FiltroDeProductos,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<Producto>>;

  /** Activo o archivado: el caso de uso decide qué hacer con un archivado. */
  buscar(clinicaId: string, productoId: string, tx?: ContextoTransaccion): Promise<Producto | null>;

  /** Un código repetido en la clínica (también en una carrera) lanza `CODIGO_PRODUCTO_DUPLICADO`. */
  crear(producto: Producto, creadoPor: string, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Guarda los datos, el estado y la auditoría si la versión en la base sigue siendo la de
   * `producto`, y sube la versión en uno. `false` = otra persona lo modificó antes.
   */
  guardar(producto: Producto, actualizadoPor: string, tx?: ContextoTransaccion): Promise<boolean>;
}

export const PRODUCTO_REPOSITORY_PORT = Symbol('PRODUCTO_REPOSITORY_PORT');
