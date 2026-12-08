// Feature M4-009
// Acceso a datos de `dispensacion_item` con Prisma Client tipado, siempre con `clinicaId`. Solo inserta.
// La cantidad y el precio viajan como texto decimal.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { LineaDispensada } from '../../../../../domain/model/dispensacion/linea-dispensada';
import type { DispensacionItemRepositoryPort } from '../../../../../domain/ports/out/dispensacion/dispensacion-item.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaDispensacionItemRepository implements DispensacionItemRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async crear(lineas: readonly LineaDispensada[], tx: ContextoTransaccion): Promise<void> {
    if (lineas.length === 0) return;
    try {
      await this.db(tx).dispensacionItem.createMany({
        data: lineas.map((l) => ({
          id: l.id,
          clinicaId: l.clinicaId,
          dispensacionId: l.dispensacionId,
          itemId: l.itemId,
          productoId: l.productoId,
          loteId: l.loteId,
          codigoLote: l.codigoLote,
          cantidad: l.cantidad,
          precioBase: l.precioBase,
          categoriaImpuesto: l.categoriaImpuesto,
        })),
      });
    } catch (error) {
      throw errorSinDatos(error, 'líneas dispensadas');
    }
  }
}
