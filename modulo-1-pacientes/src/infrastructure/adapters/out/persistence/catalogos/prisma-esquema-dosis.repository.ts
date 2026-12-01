// Feature M1-001
// Acceso a datos de las dosis del esquema. Todo filtra por `clinicaId`. Las dosis no se borran
// (BR-002): las que salen del esquema llegan aquí con `activa = false` y se actualizan.
import type { Prisma, PrismaClient } from '@prisma/client';
import { DosisEsquema } from '../../../../../domain/model/catalogos/esquema-vacunacion';
import type { EsquemaDosisRepositoryPort } from '../../../../../domain/ports/out/catalogos/esquema-dosis.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaEsquemaDosisRepository implements EsquemaDosisRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listar(
    clinicaId: string,
    esquemaId: string,
    tx?: ContextoTransaccion,
  ): Promise<DosisEsquema[]> {
    const filas = await this.db(tx).esquemaDosis.findMany({
      where: { clinicaId, esquemaId },
      orderBy: [{ orden: 'asc' }, { codigo: 'asc' }],
    });
    return filas.map(
      (f) =>
        new DosisEsquema({
          id: f.id,
          dosisCodigo: f.codigo,
          nombre: f.nombre,
          orden: f.orden,
          edadMinimaSemanas: f.edadMinimaSemanas,
          intervaloDias: f.intervaloDias,
          activa: f.activa,
        }),
    );
  }

  async guardar(
    clinicaId: string,
    esquemaId: string,
    dosis: readonly DosisEsquema[],
    tx: ContextoTransaccion,
  ): Promise<void> {
    const cliente = clienteDe(tx);
    const existentes = await cliente.esquemaDosis.findMany({
      where: { clinicaId, esquemaId },
      select: { id: true },
    });
    const ids = new Set(existentes.map((e) => e.id));
    for (const d of dosis) {
      const datos = {
        nombre: d.nombre,
        orden: d.orden,
        edadMinimaSemanas: d.edadMinimaSemanas,
        intervaloDias: d.intervaloDias,
        activa: d.activa,
      };
      if (ids.has(d.id)) {
        await cliente.esquemaDosis.updateMany({
          where: { id: d.id, clinicaId, esquemaId },
          data: datos,
        });
      } else {
        await cliente.esquemaDosis.create({
          data: { id: d.id, clinicaId, esquemaId, codigo: d.dosisCodigo, ...datos },
        });
      }
    }
  }
}
