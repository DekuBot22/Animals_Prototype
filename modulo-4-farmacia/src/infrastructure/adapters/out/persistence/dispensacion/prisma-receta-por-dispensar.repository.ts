// Feature M4-008
// Acceso a datos de `receta_por_dispensar` con Prisma Client tipado, siempre con `clinicaId`. La
// idempotencia por `recetaId` la da la PK: `createMany({ skipDuplicates })` es `INSERT ... ON CONFLICT
// DO NOTHING`, así que dos avisos simultáneos con distinto `eventoId` no fallan ni duplican. Las demás
// violaciones permanentes (clave foránea, CHECK, valor largo, otra única) son `RecetaNoGuardableError`.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { RecetaDispensar } from '../../../../../domain/model/dispensacion/receta-dispensar';
import type { RecetaPorDispensarRepositoryPort } from '../../../../../domain/ports/out/dispensacion/receta-por-dispensar.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { traducirErrorDeReceta } from './traduccion-errores-receta';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaRecetaPorDispensarRepository implements RecetaPorDispensarRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async existe(clinicaId: string, recetaId: string, tx?: ContextoTransaccion): Promise<boolean> {
    try {
      const fila = await this.db(tx).recetaPorDispensar.findFirst({
        where: { clinicaId, id: recetaId },
        select: { id: true },
      });
      return fila !== null;
    } catch (error) {
      throw errorSinDatos(error, 'recetas por dispensar');
    }
  }

  async insertarSiNoExiste(receta: RecetaDispensar, tx?: ContextoTransaccion): Promise<boolean> {
    try {
      const { count } = await this.db(tx).recetaPorDispensar.createMany({
        data: [
          {
            id: receta.id,
            clinicaId: receta.clinicaId,
            codigo: receta.codigo,
            sedeEmisionId: receta.sedeEmisionId,
            atencionId: receta.atencionId,
            mascotaId: receta.mascotaId,
            mascotaNombre: receta.mascotaNombre,
            especieCodigo: receta.especieCodigo,
            tutorId: receta.tutorId,
            tutorNombre: receta.tutorNombre,
            tutorTipoDocumento: receta.tutorTipoDocumento,
            tutorNumeroDocumento: receta.tutorNumeroDocumento,
            veterinarioNombre: receta.veterinarioNombre,
            tarjetaProfesional: receta.tarjetaProfesional,
            emitidaEn: receta.emitidaEn,
            venceEn: new Date(`${receta.venceEn}T00:00:00.000Z`),
            estado: receta.estado,
            recibidaEn: receta.recibidaEn,
          },
        ],
        skipDuplicates: true,
      });
      return count === 1;
    } catch (error) {
      throw traducirErrorDeReceta(error, 'recetas por dispensar');
    }
  }
}
