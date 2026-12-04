// Feature M4-003
// Acceso a datos de los lotes. Siempre con `clinicaId`. `asegurar` crea el lote con
// `INSERT … ON CONFLICT DO NOTHING` (`createMany` con `skipDuplicates`) para que una carrera por el
// mismo código no rompa la transacción, y después lo lee. Sin SQL crudo; la cantidad viaja como texto.
import { Prisma, type PrismaClient } from '@prisma/client';
import { Lote } from '../../../../../domain/model/inventario/lote';
import type { LoteRepositoryPort } from '../../../../../domain/ports/out/inventario/lote.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';

type FilaLote = Prisma.LoteGetPayload<object>;

export const fechaAYmd = (fecha: Date | null): string | null =>
  fecha === null ? null : fecha.toISOString().slice(0, 10);

export function loteDeFila(fila: FilaLote): Lote {
  return new Lote({
    id: fila.id,
    clinicaId: fila.clinicaId,
    sedeId: fila.sedeId,
    productoId: fila.productoId,
    codigoLote: fila.codigoLote,
    fechaVencimiento: fechaAYmd(fila.fechaVencimiento),
    cantidadDisponible: fila.cantidadDisponible.toFixed(2),
    esTecnico: fila.esTecnico,
    creadoEn: fila.creadoEn,
  });
}

export class PrismaLoteRepository implements LoteRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async asegurar(lote: Lote, tx?: ContextoTransaccion): Promise<Lote> {
    try {
      await this.db(tx).lote.createMany({
        data: [
          {
            id: lote.id,
            clinicaId: lote.clinicaId,
            sedeId: lote.sedeId,
            productoId: lote.productoId,
            codigoLote: lote.codigoLote,
            fechaVencimiento:
              lote.fechaVencimiento === null
                ? null
                : new Date(`${lote.fechaVencimiento}T00:00:00.000Z`),
            cantidadDisponible: lote.cantidadDisponible,
            esTecnico: lote.esTecnico,
            creadoEn: lote.creadoEn,
          },
        ],
        skipDuplicates: true,
      });
      const fila = await this.db(tx).lote.findFirst({
        where: {
          clinicaId: lote.clinicaId,
          sedeId: lote.sedeId,
          productoId: lote.productoId,
          codigoLote: lote.codigoLote,
        },
      });
      if (!fila) throw new Error('El lote no quedó guardado');
      return loteDeFila(fila);
    } catch (error) {
      throw errorSinDatos(error, 'lotes');
    }
  }
}
