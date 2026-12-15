// Feature M3-007
import { ErrorDominio } from '../../../../domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../../domain/errors/producto-no-encontrado.error';
import {
  paginaProductosDesde,
  productoVendibleDesde,
} from '../../../../domain/model/caja/producto-vendible';
import type { ConsultaProductos, FarmaciaPort } from '../../../../domain/ports/out/farmacia.port';
import type { Entorno } from '../../../config/entorno';
import type { ContextoPeticionService } from '../../in/http/contexto/contexto-peticion.service';
import type { ClienteHttpBase } from './cliente-http-base';
import { fabricaConsulta } from './consulta-externa';

const ruta = '/api/productos';
export function fabricaFarmacia(contexto: ContextoPeticionService, entorno: Entorno) {
  return fabricaConsulta(contexto, entorno, {
    conSede: true,
    rutaDetalle: ruta,
    codigo404: 'PRODUCTO_NO_ENCONTRADO',
  });
}
export class FarmaciaHttpClient implements FarmaciaPort {
  constructor(private readonly cliente: ClienteHttpBase) {}
  buscarProductos({ q, soloConExistencia }: ConsultaProductos) {
    return this.cliente.get(ruta, {
      query: { q, soloConExistencia },
      validar: paginaProductosDesde,
    });
  }
  async obtenerProducto(productoId: string) {
    try {
      return await this.cliente.get(ruta + '/' + encodeURIComponent(productoId), {
        validar: productoVendibleDesde,
      });
    } catch (error) {
      if (error instanceof ErrorDominio && error.codigo === 'PRODUCTO_NO_ENCONTRADO')
        throw new ProductoNoEncontradoError();
      throw error;
    }
  }
}
