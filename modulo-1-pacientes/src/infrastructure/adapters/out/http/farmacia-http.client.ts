// Feature M1-008
// Adaptador del puerto `FarmaciaPort` sobre el cliente HTTP de la base (timeout
// `FARMACIA_TIMEOUT_MS`, circuit breaker de 5 fallos y 30 s, cabeceras `Authorization`,
// `X-Modulo-Cliente: PACIENTES`, `X-Correlacion-Id` y `X-Sede-Id`). Es el ÚNICO traductor de las
// respuestas de S-M4-01 (lo reutilizan los endpoints de apoyo, M1-010 y M1-011):
//   200 con cuerpo válido ................. los datos
//   404 PRODUCTO_NO_ENCONTRADO (detalle) .. PRODUCTO_NO_ENCONTRADO (no cuenta para el circuito)
//   timeout, 5xx, red, cuerpo malformado, otro 4xx, cualquier otro 404 y circuito abierto
//                                           424 FARMACIA_NO_DISPONIBLE
// Nunca se sustituye un dato que falta por un valor supuesto.
import {
  DependenciaNoDisponibleError,
  ErrorDominio,
} from '../../../../domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../../domain/errors/producto-no-encontrado.error';
import type { ConsultaDeProductos } from '../../../../domain/model/clinica/consulta-de-productos';
import {
  productoDisponibleDesde,
  resultadoDeBusquedaDesde,
  type ProductoDisponible,
  type ResultadoDeBusquedaDeProductos,
} from '../../../../domain/model/clinica/producto-disponible';
import type { FarmaciaPort } from '../../../../domain/ports/out/farmacia.port';
import type { ClienteHttpBase } from './cliente-http-base';

export const RUTA_PRODUCTOS_M4 = '/api/productos';
const CODIGO_PRODUCTO_NO_ENCONTRADO = 'PRODUCTO_NO_ENCONTRADO';

export class FarmaciaHttpClient implements FarmaciaPort {
  constructor(private readonly cliente: ClienteHttpBase) {}

  async buscarProductos(consulta: ConsultaDeProductos): Promise<ResultadoDeBusquedaDeProductos> {
    try {
      return await this.cliente.get(RUTA_PRODUCTOS_M4, {
        query: {
          q: consulta.q,
          categoria: consulta.categoria,
          pagina: consulta.pagina,
          tamanoPagina: consulta.tamanoPagina,
        },
        validar: (cuerpo) =>
          resultadoDeBusquedaDesde(cuerpo, consulta.pagina, consulta.tamanoPagina),
      });
    } catch (error) {
      // La búsqueda no tiene un «no existe»: cualquier 404 es una falla de Farmacia.
      throw traducir(error, false);
    }
  }

  async obtenerProducto(productoId: string): Promise<ProductoDisponible> {
    try {
      return await this.cliente.get(`${RUTA_PRODUCTOS_M4}/${encodeURIComponent(productoId)}`, {
        validar: productoDisponibleDesde,
      });
    } catch (error) {
      throw traducir(error, true);
    }
  }
}

function traducir(error: unknown, esDetalle: boolean): unknown {
  if (error instanceof DependenciaNoDisponibleError) return error;
  if (error instanceof ErrorDominio) {
    if (esDetalle && error.codigo === CODIGO_PRODUCTO_NO_ENCONTRADO)
      return new ProductoNoEncontradoError();
    // Un 404 con otro código (u otro error de negocio de M4) no es «el producto no existe».
    return new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE');
  }
  return error;
}
