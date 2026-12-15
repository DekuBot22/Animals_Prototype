// Feature M3-007
import { DatosInvalidosError } from '../../../domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type { ConsultarProductosYExistenciasM4UseCase } from '../../../domain/ports/in/caja/consultar-productos-y-existencias-m4.use-case';
import type { ConsultaProductos, FarmaciaPort } from '../../../domain/ports/out/farmacia.port';

export class ConsultarProductosYExistenciasM4Service
  implements ConsultarProductosYExistenciasM4UseCase
{
  constructor(private readonly farmacia: FarmaciaPort) {}
  async buscar({ q, soloConExistencia }: ConsultaProductos) {
    const termino = q.trim();
    const largo = Array.from(termino).length;
    if (largo < 2)
      throw new DatosInvalidosError([{ campo: 'q', problema: 'Escriba al menos dos caracteres.' }]);
    // M4 rechaza más de 100 caracteres con 400, que M3 mostraría como FARMACIA_NO_DISPONIBLE.
    if (largo > 100)
      throw new DatosInvalidosError([
        { campo: 'q', problema: 'Escriba como máximo 100 caracteres.' },
      ]);
    return this.farmacia.buscarProductos({ q: termino, soloConExistencia });
  }
  async obtener(productoId: string) {
    if (!PATRON_UUID.test(productoId)) throw new ProductoNoEncontradoError();
    return this.farmacia.obtenerProducto(productoId.toLowerCase());
  }
}
