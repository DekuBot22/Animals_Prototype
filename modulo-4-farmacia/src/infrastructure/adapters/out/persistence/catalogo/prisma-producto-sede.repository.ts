// Feature M4-002
// Acceso a datos del stock mínimo por sede. Siempre con `clinicaId`. Los mínimos viajan como texto
// decimal (columna `Decimal`), nunca como `number`.
import { Prisma, type PrismaClient } from '@prisma/client';
import { StockMinimo } from '../../../../../domain/model/catalogo/stock-minimo';
import type { ProductoSedeRepositoryPort } from '../../../../../domain/ports/out/catalogo/producto-sede.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { errorSinDatos } from './traduccion-errores-prisma';

export class PrismaProductoSedeRepository implements ProductoSedeRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listarDe(
    clinicaId: string,
    productoIds: string[],
    tx?: ContextoTransaccion,
  ): Promise<Map<string, StockMinimo[]>> {
    const resultado = new Map<string, StockMinimo[]>();
    if (productoIds.length === 0) return resultado;
    try {
      const filas = await this.db(tx).productoSede.findMany({
        where: { clinicaId, productoId: { in: productoIds } },
        orderBy: [{ sedeId: 'asc' }],
      });
      for (const f of filas) {
        const lista = resultado.get(f.productoId) ?? [];
        lista.push(StockMinimo.desdeGuardado(f.sedeId, f.stockMinimo.toFixed(2)));
        resultado.set(f.productoId, lista);
      }
      return resultado;
    } catch (error) {
      throw errorSinDatos(error, 'stock mínimo');
    }
  }

  async definir(
    clinicaId: string,
    productoId: string,
    minimos: StockMinimo[],
    tx?: ContextoTransaccion,
  ): Promise<void> {
    try {
      for (const m of minimos) {
        // Primero se actualiza con `clinicaId` en el filtro; si no había fila, se crea.
        const cambiadas = await this.db(tx).productoSede.updateMany({
          where: { clinicaId, productoId, sedeId: m.sedeId },
          data: { stockMinimo: m.stockMinimo },
        });
        if (cambiadas.count === 0) {
          await this.db(tx).productoSede.create({
            data: { productoId, sedeId: m.sedeId, clinicaId, stockMinimo: m.stockMinimo },
          });
        }
      }
    } catch (error) {
      throw errorSinDatos(error, 'stock mínimo');
    }
  }
}
