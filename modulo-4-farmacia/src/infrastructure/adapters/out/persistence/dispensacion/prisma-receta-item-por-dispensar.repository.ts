// Feature M4-008
// Acceso a datos de `receta_item_por_dispensar` con Prisma Client tipado, siempre con `clinicaId`. Una
// violación permanente de la base (única, clave foránea, CHECK, valor largo) se lanza como
// `RecetaNoGuardableError` (revisión manual), nunca como falla transitoria. Aquí no hay idempotencia por
// recetaId: los ítems solo se insertan si la receta se acaba de crear.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { ItemPorDispensar } from '../../../../../domain/model/dispensacion/receta-dispensar';
import type { RecetaItemPorDispensarRepositoryPort } from '../../../../../domain/ports/out/dispensacion/receta-item-por-dispensar.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { traducirErrorDeReceta } from './traduccion-errores-receta';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaRecetaItemPorDispensarRepository
  implements RecetaItemPorDispensarRepositoryPort
{
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async agregar(items: readonly ItemPorDispensar[], tx?: ContextoTransaccion): Promise<void> {
    if (items.length === 0) return;
    try {
      await this.db(tx).recetaItemPorDispensar.createMany({
        data: items.map((i) => ({
          id: i.id,
          itemId: i.itemId,
          clinicaId: i.clinicaId,
          recetaId: i.recetaId,
          orden: i.orden,
          productoId: i.productoId,
          seCompraAfuera: i.seCompraAfuera,
          descripcion: i.descripcion,
          unidad: i.unidad,
          indicaciones: i.indicaciones,
          cantidadPrescrita: i.cantidadPrescrita,
          cantidadDispensada: i.cantidadDispensada,
          cantidadPendiente: i.cantidadPendiente,
        })),
      });
    } catch (error) {
      throw traducirErrorDeReceta(error, 'ítems de recetas por dispensar');
    }
  }
}
