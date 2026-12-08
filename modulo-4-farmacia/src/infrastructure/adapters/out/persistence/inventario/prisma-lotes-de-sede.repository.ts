// Feature M4-006
// Lectura de los lotes de una sede con Prisma Client tipado, siempre con `clinicaId` y `sedeId`. Trae
// también los lotes en 0 y los vencidos (el caso de uso decide cuáles se ofrecen); la cantidad viaja
// como texto. Una sola consulta para todos los productos de la página (sin N+1). Solo lee.
import type { PrismaClient } from '@prisma/client';
import type { Lote } from '../../../../../domain/model/inventario/lote';
import type { LotesDeSedeRepositoryPort } from '../../../../../domain/ports/out/inventario/lotes-de-sede.repository.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { loteDeFila } from './prisma-lote.repository';

export class PrismaLotesDeSedeRepository implements LotesDeSedeRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async listarDe(
    clinicaId: string,
    sedeId: string,
    productoIds: readonly string[],
  ): Promise<Map<string, Lote[]>> {
    const porProducto = new Map<string, Lote[]>();
    if (productoIds.length === 0) return porProducto;
    try {
      const filas = await this.prisma.lote.findMany({
        where: { clinicaId, sedeId, productoId: { in: [...productoIds] } },
      });
      for (const fila of filas) {
        const lista = porProducto.get(fila.productoId) ?? [];
        lista.push(loteDeFila(fila));
        porProducto.set(fila.productoId, lista);
      }
      return porProducto;
    } catch (error) {
      throw errorSinDatos(error, 'lotes de la sede');
    }
  }
}
