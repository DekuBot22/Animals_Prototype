// Feature M1-008
// Puerto de salida hacia Farmacia (M4), servicio S-M4-01. Lo usan esta feature (proxy para las
// pantallas), M1-010 (insumos y vacunas) y M1-011 (medicamentos de la receta). Siempre en nombre
// del usuario de la petición y de su sede activa; M1 no guarda copia del catálogo.
import type { ConsultaDeProductos } from '../../model/clinica/consulta-de-productos';
import type {
  ProductoDisponible,
  ResultadoDeBusquedaDeProductos,
} from '../../model/clinica/producto-disponible';

export interface FarmaciaPort {
  /** Productos que coinciden con `q`, con sus lotes de la sede (FEFO). Falla: 424 `FARMACIA_NO_DISPONIBLE`. */
  buscarProductos(consulta: ConsultaDeProductos): Promise<ResultadoDeBusquedaDeProductos>;

  /**
   * Un producto con sus lotes de la sede. Si Farmacia dice que no existe: `PRODUCTO_NO_ENCONTRADO`
   * (sin reintentar). Cualquier otra falla: 424 `FARMACIA_NO_DISPONIBLE`.
   */
  obtenerProducto(productoId: string): Promise<ProductoDisponible>;
}

export const FARMACIA_PORT = Symbol('FARMACIA_PORT');
