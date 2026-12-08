// Feature M4-005
// Acceso a datos de los ajustes. Siempre con `clinicaId`; cantidades como texto; sin SQL crudo.
// `bloquearLote` toma el candado de fila del lote con un `UPDATE ... SET cantidad = cantidad + 0`
// (Prisma `updateMany` con `increment: '0'`): en PostgreSQL un UPDATE bloquea la fila hasta que termina
// la transacción, así otro ajuste del mismo lote espera, y la lectura que sigue ve el saldo vigente.
// Un ajuste solo se inserta.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { AjusteInventario } from '../../../../../domain/model/inventario/ajuste-inventario';
import type { Lote } from '../../../../../domain/model/inventario/lote';
import type { AjusteInventarioRepositoryPort } from '../../../../../domain/ports/out/inventario/ajuste-inventario.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';
import { loteDeFila } from './prisma-lote.repository';

export class PrismaAjusteInventarioRepository implements AjusteInventarioRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async bloquearLote(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
    tx?: ContextoTransaccion,
  ): Promise<Lote | null> {
    try {
      const where = { id: loteId, clinicaId, sedeId, productoId };
      const { count } = await this.db(tx).lote.updateMany({
        where,
        data: { cantidadDisponible: { increment: '0' } },
      });
      if (count === 0) return null;
      const fila = await this.db(tx).lote.findFirst({ where });
      return fila ? loteDeFila(fila) : null;
    } catch (error) {
      throw errorSinDatos(error, 'lotes');
    }
  }

  async listarLotesDeProducto(
    clinicaId: string,
    sedeId: string,
    productoId: string,
  ): Promise<Lote[]> {
    try {
      const filas = await this.db().lote.findMany({
        where: { clinicaId, sedeId, productoId },
        orderBy: [{ fechaVencimiento: { sort: 'asc', nulls: 'last' } }, { codigoLote: 'asc' }],
      });
      return filas.map(loteDeFila);
    } catch (error) {
      throw errorSinDatos(error, 'lotes');
    }
  }

  async crear(ajuste: AjusteInventario, tx?: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).ajusteInventario.create({
        data: {
          id: ajuste.id,
          clinicaId: ajuste.clinicaId,
          sedeId: ajuste.sedeId,
          productoId: ajuste.productoId,
          loteId: ajuste.loteId,
          tipo: ajuste.tipo,
          cantidad: ajuste.cantidad,
          cantidadContada: ajuste.cantidadContada,
          motivo: ajuste.motivo,
          observacion: ajuste.observacion,
          registradoPor: ajuste.registradoPor,
          registradoEn: ajuste.registradoEn,
        },
      });
    } catch (error) {
      throw errorSinDatos(error, 'ajustes de inventario');
    }
  }
}
