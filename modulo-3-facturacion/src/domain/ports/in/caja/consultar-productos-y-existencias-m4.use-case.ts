// Feature M3-007
import type { ProductoVendible } from '../../../model/caja/producto-vendible';
import type { Pagina } from '../../../model/shared/paginacion';
import type { ConsultaProductos } from '../../out/farmacia.port';

export interface ConsultarProductosYExistenciasM4UseCase {
  buscar(consulta: ConsultaProductos): Promise<Pagina<ProductoVendible>>;
  obtener(productoId: string): Promise<ProductoVendible>;
}
export const CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4 = Symbol('CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4');
