// Feature M1-008
// Puerto de entrada de «Consultar productos y existencias (M4)»: lo que las pantallas de atención
// piden a Farmacia a través de M1.
import type { ConsultaDeProductosEntrada } from '../../../model/clinica/consulta-de-productos';
import type {
  ProductoDisponible,
  ResultadoDeBusquedaDeProductos,
} from '../../../model/clinica/producto-disponible';

export interface ConsultarProductosYExistenciasM4UseCase {
  /** US1: busca productos (`q` de al menos 2 caracteres) con sus lotes de la sede. */
  buscar(consulta: ConsultaDeProductosEntrada): Promise<ResultadoDeBusquedaDeProductos>;

  /** US1: un producto por id; inexistente es `PRODUCTO_NO_ENCONTRADO`. */
  obtener(productoId: string): Promise<ProductoDisponible>;
}

export const CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE = Symbol(
  'CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE',
);
