// Feature M1-001
// Acceso a datos de la cabecera del esquema de vacunación. Todo filtra por `clinicaId`. La hora de
// `actualizado_en` la pone Prisma (`@updatedAt`) al crear y al actualizar; el autor, este adaptador.
import { Prisma, type PrismaClient } from '@prisma/client';
import { VersionEnConflictoError } from '../../../../../domain/errors/error-dominio';
import type { CabeceraEsquema } from '../../../../../domain/model/catalogos/esquema-vacunacion';
import type {
  CabeceraEsquemaLeida,
  EsquemaVacunacionRepositoryPort,
} from '../../../../../domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaEsquemaVacunacionRepository implements EsquemaVacunacionRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async buscarPorEspecie(
    clinicaId: string,
    especieId: string,
    tx?: ContextoTransaccion,
  ): Promise<CabeceraEsquemaLeida | null> {
    const fila = await this.db(tx).esquemaVacunacion.findFirst({
      where: { clinicaId, especieId },
    });
    if (!fila) return null;
    return {
      id: fila.id,
      clinicaId: fila.clinicaId,
      especieId: fila.especieId,
      nombre: fila.nombre,
      version: fila.version,
      actualizadoEn: fila.actualizadoEn,
    };
  }

  async crear(cabecera: CabeceraEsquema, actorId: string, tx: ContextoTransaccion): Promise<void> {
    try {
      await clienteDe(tx).esquemaVacunacion.create({
        data: {
          id: cabecera.id,
          clinicaId: cabecera.clinicaId,
          especieId: cabecera.especieId,
          nombre: cabecera.nombre,
          actualizadoPor: actorId,
        },
      });
    } catch (error) {
      // Otra persona guardó el primer esquema de la especie en el mismo instante.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new VersionEnConflictoError();
      }
      throw error;
    }
  }

  async guardar(
    cabecera: CabeceraEsquema,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await clienteDe(tx).esquemaVacunacion.updateMany({
      where: { id: cabecera.id, clinicaId: cabecera.clinicaId, version: cabecera.version },
      data: { nombre: cabecera.nombre, actualizadoPor: actorId, version: { increment: 1 } },
    });
    return resultado.count === 1;
  }
}
