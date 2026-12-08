// Feature M4-012
import { Prisma } from '@prisma/client';
import type { ItemDeOrden } from '../../../../../domain/model/compras/orden-compra';
import type { OrdenCompraItemRepositoryPort } from '../../../../../domain/ports/out/compras/orden-compra-item.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaOrdenCompraItemRepository implements OrdenCompraItemRepositoryPort {
  async reemplazar(
    clinicaId: string,
    ordenId: string,
    items: readonly ItemDeOrden[],
    tx: ContextoTransaccion,
  ) {
    const db = clienteDe(tx);
    try {
      await db.ordenCompraItem.deleteMany({ where: { clinicaId, ordenId } });
      await db.ordenCompraItem.createMany({
        data: items.map((item) => ({
          id: item.id,
          clinicaId,
          ordenId,
          productoId: item.productoId,
          cantidad: item.cantidad,
          costoEstimado: item.costoEstimado,
          cantidadRecibida: item.cantidadRecibida,
        })),
      });
    } catch (error) {
      throw errorSinDatos(error, 'ítems de órdenes de compra');
    }
  }

  async acumular(
    clinicaId: string,
    ordenId: string,
    cantidades: ReadonlyMap<string, string>,
    tx: ContextoTransaccion,
  ) {
    if (!cantidades.size) return;
    const db = clienteDe(tx);
    const valores = [...cantidades].map(
      ([productoId, cantidad]) => Prisma.sql`(${productoId}::uuid, ${cantidad}::numeric)`,
    );
    try {
      await db.$executeRaw`
        UPDATE orden_compra_item AS item
        SET cantidad_recibida = recibido.cantidad
        FROM (VALUES ${Prisma.join(valores)}) AS recibido(producto_id, cantidad)
        WHERE item.clinica_id = ${clinicaId}::uuid AND item.orden_id = ${ordenId}::uuid
          AND item.producto_id = recibido.producto_id
      `;
    } catch (error) {
      throw errorSinDatos(error, 'recepciones de órdenes de compra');
    }
  }
}
