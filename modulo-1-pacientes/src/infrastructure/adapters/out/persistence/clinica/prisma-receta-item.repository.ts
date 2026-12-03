// Feature M1-011
// Acceso a datos de los ítems de receta. Prisma Client tipado, sin SQL crudo. Todo filtra por
// `clinicaId`. Los ítems se reemplazan completos (borrar y volver a escribir en la misma transacción
// que la receta); `orden` conserva el orden en que el veterinario los escribió. Cantidades como texto.
import { Prisma, type PrismaClient } from '@prisma/client';
import { ItemReceta } from '../../../../../domain/model/clinica/item-receta';
import type { RecetaItemRepositoryPort } from '../../../../../domain/ports/out/clinica/receta-item.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaItem = Prisma.RecetaItemGetPayload<object>;

export function itemRecetaDeFila(fila: FilaItem): ItemReceta {
  return new ItemReceta({
    id: fila.id,
    clinicaId: fila.clinicaId,
    recetaId: fila.recetaId,
    productoId: fila.productoId,
    descripcion: fila.descripcion,
    cantidad: fila.cantidad.toFixed(2),
    unidad: fila.unidad,
    indicaciones: fila.indicaciones,
  });
}

export class PrismaRecetaItemRepository implements RecetaItemRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listarPorReceta(
    clinicaId: string,
    recetaId: string,
    tx?: ContextoTransaccion,
  ): Promise<ItemReceta[]> {
    const filas = await this.ejecutar(() =>
      this.db(tx).recetaItem.findMany({
        where: { clinicaId, recetaId },
        orderBy: { orden: 'asc' },
      }),
    );
    return filas.map(itemRecetaDeFila);
  }

  /** Solo una receta en BORRADOR cambia de ítems (FR-004): la emitida no se reemplaza. */
  async reemplazar(
    clinicaId: string,
    recetaId: string,
    items: readonly ItemReceta[],
    tx: ContextoTransaccion,
  ): Promise<void> {
    const cliente = this.db(tx);
    await this.ejecutar(async () => {
      const borrador = await cliente.receta.count({
        where: { id: recetaId, clinicaId, estado: 'BORRADOR' },
      });
      if (borrador === 0) throw new Error('La receta no es un borrador');
      await cliente.recetaItem.deleteMany({ where: { clinicaId, recetaId } });
      await cliente.recetaItem.createMany({
        data: items.map((item, orden) => ({
          id: item.id,
          clinicaId: item.clinicaId,
          recetaId: item.recetaId,
          orden,
          productoId: item.productoId,
          descripcion: item.descripcion,
          cantidad: item.cantidad,
          unidad: item.unidad,
          indicaciones: item.indicaciones,
        })),
      });
    });
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /** Un fallo de Prisma trae los datos de la consulta: se reemplaza por uno sin ellos. */
  private traducir(error: unknown): unknown {
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de los ítems de la receta (${motivo})`);
  }
}
