// Feature M4-002
// Acceso a datos del historial de precios. Solo agrega y lee: no hay `update` ni `delete` (FR-005:
// lo ya informado no cambia). Siempre con `clinicaId`.
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  CambioDePrecio,
  CategoriaImpuesto,
} from '../../../../../domain/model/catalogo/producto';
import type { ProductoPrecioHistorialRepositoryPort } from '../../../../../domain/ports/out/catalogo/producto-precio-historial.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { errorSinDatos } from './traduccion-errores-prisma';

export class PrismaProductoPrecioHistorialRepository
  implements ProductoPrecioHistorialRepositoryPort
{
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async registrar(cambio: CambioDePrecio, tx?: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).productoPrecioHistorial.create({
        data: {
          id: cambio.id,
          clinicaId: cambio.clinicaId,
          productoId: cambio.productoId,
          precioAnterior: cambio.precioAnterior,
          precioNuevo: cambio.precioNuevo,
          categoriaAnterior: cambio.categoriaAnterior,
          categoriaNueva: cambio.categoriaNueva,
          cambiadoPor: cambio.cambiadoPor,
          cambiadoEn: cambio.cambiadoEn,
        },
      });
    } catch (error) {
      throw errorSinDatos(error, 'historial de precios');
    }
  }

  async listar(
    clinicaId: string,
    productoId: string,
    tx?: ContextoTransaccion,
  ): Promise<CambioDePrecio[]> {
    try {
      const filas = await this.db(tx).productoPrecioHistorial.findMany({
        where: { clinicaId, productoId },
        orderBy: [{ cambiadoEn: 'desc' }, { id: 'desc' }],
      });
      return filas.map((f) => ({
        id: f.id,
        clinicaId: f.clinicaId,
        productoId: f.productoId,
        precioAnterior: f.precioAnterior === null ? null : f.precioAnterior.toFixed(2),
        precioNuevo: f.precioNuevo.toFixed(2),
        categoriaAnterior: f.categoriaAnterior as CategoriaImpuesto | null,
        categoriaNueva: f.categoriaNueva as CategoriaImpuesto,
        cambiadoPor: f.cambiadoPor,
        cambiadoEn: f.cambiadoEn,
      }));
    } catch (error) {
      throw errorSinDatos(error, 'historial de precios');
    }
  }
}
