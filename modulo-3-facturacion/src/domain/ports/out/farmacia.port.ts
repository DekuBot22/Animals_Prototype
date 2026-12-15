// Feature M3-007
import type { ProductoVendible } from '../../model/caja/producto-vendible';
import type { Pagina } from '../../model/shared/paginacion';

export interface ConsultaProductos {
  q: string;
  soloConExistencia?: boolean;
}
export interface FarmaciaPort {
  buscarProductos(consulta: ConsultaProductos): Promise<Pagina<ProductoVendible>>;
  obtenerProducto(productoId: string): Promise<ProductoVendible>;
}
export const FARMACIA_PORT = Symbol('FARMACIA_PORT');
