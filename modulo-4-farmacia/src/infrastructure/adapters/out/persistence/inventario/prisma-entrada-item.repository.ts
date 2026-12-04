// Feature M4-003
// Acceso a datos de los ítems de entrada. Siempre con `clinicaId`. Solo `create` y `findMany`.
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  EntradaItem,
  ItemDeEntradaLeido,
} from '../../../../../domain/model/inventario/entrada-mercancia';
import type { EntradaItemRepositoryPort } from '../../../../../domain/ports/out/inventario/entrada-item.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';
import { fechaAYmd } from './prisma-lote.repository';

export class PrismaEntradaItemRepository implements EntradaItemRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async crear(item: EntradaItem, tx?: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).entradaItem.create({
        data: {
          id: item.id,
          clinicaId: item.clinicaId,
          entradaId: item.entradaId,
          orden: item.orden,
          productoId: item.productoId,
          loteId: item.loteId,
          cantidad: item.cantidad,
          costoUnitario: item.costoUnitario,
        },
      });
    } catch (error) {
      throw errorSinDatos(error, 'ítems de entrada');
    }
  }

  async listarDe(
    clinicaId: string,
    entradaIds: string[],
    tx?: ContextoTransaccion,
  ): Promise<Map<string, ItemDeEntradaLeido[]>> {
    const resultado = new Map<string, ItemDeEntradaLeido[]>();
    if (entradaIds.length === 0) return resultado;
    try {
      const filas = await this.db(tx).entradaItem.findMany({
        where: { clinicaId, entradaId: { in: entradaIds } },
        include: { lote: { select: { codigoLote: true, fechaVencimiento: true } } },
        orderBy: [{ entradaId: 'asc' }, { orden: 'asc' }],
      });
      for (const f of filas) {
        const lista = resultado.get(f.entradaId) ?? [];
        lista.push({
          id: f.id,
          clinicaId: f.clinicaId,
          entradaId: f.entradaId,
          orden: f.orden,
          productoId: f.productoId,
          loteId: f.loteId,
          cantidad: f.cantidad.toFixed(2),
          costoUnitario: f.costoUnitario.toFixed(2),
          codigoLote: f.lote.codigoLote,
          fechaVencimiento: fechaAYmd(f.lote.fechaVencimiento),
        });
        resultado.set(f.entradaId, lista);
      }
      return resultado;
    } catch (error) {
      throw errorSinDatos(error, 'ítems de entrada');
    }
  }
}
