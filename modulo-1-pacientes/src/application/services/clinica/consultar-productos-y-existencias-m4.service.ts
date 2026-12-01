// Feature M1-008
// Caso de uso «Consultar productos y existencias (M4)» (US1): valida la consulta y la delega al
// puerto de Farmacia. No guarda nada (M1 no copia el catálogo de M4) ni usa transacción. El token
// y la sede del usuario los reenvía el adaptador desde el contexto de la petición.
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import {
  validarConsultaDeProductos,
  type ConsultaDeProductosEntrada,
} from '../../../domain/model/clinica/consulta-de-productos';
import type {
  ProductoDisponible,
  ResultadoDeBusquedaDeProductos,
} from '../../../domain/model/clinica/producto-disponible';
import type { ConsultarProductosYExistenciasM4UseCase } from '../../../domain/ports/in/clinica/consultar-productos-y-existencias-m4.use-case';
import type { FarmaciaPort } from '../../../domain/ports/out/farmacia.port';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ConsultarProductosYExistenciasM4Service
  implements ConsultarProductosYExistenciasM4UseCase
{
  constructor(private readonly farmacia: FarmaciaPort) {}

  async buscar(consulta: ConsultaDeProductosEntrada): Promise<ResultadoDeBusquedaDeProductos> {
    return this.farmacia.buscarProductos(validarConsultaDeProductos(consulta));
  }

  async obtener(productoId: string): Promise<ProductoDisponible> {
    // Un identificador que no es un UUID no puede ser el de ningún producto: no se molesta a M4.
    if (!UUID.test(productoId)) throw new ProductoNoEncontradoError();
    return this.farmacia.obtenerProducto(productoId);
  }
}
