// Feature M1-004
// Acceso a datos del historial de cambios de tutor. Solo se agrega (`create`) y se lee (`findMany`):
// nunca `update` ni `delete`. Todo filtra por `clinicaId`.
import { Prisma, type PrismaClient } from '@prisma/client';
import { HistorialTutor } from '../../../../../domain/model/registro/historial-tutor';
import type { MascotaTutorHistorialRepositoryPort } from '../../../../../domain/ports/out/registro/mascota-tutor-historial.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaMascotaTutorHistorialRepository implements MascotaTutorHistorialRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async agregar(historial: HistorialTutor, tx?: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).mascotaTutorHistorial.create({
        data: {
          id: historial.id,
          clinicaId: historial.clinicaId,
          mascotaId: historial.mascotaId,
          tutorAnteriorId: historial.tutorAnteriorId,
          tutorNuevoId: historial.tutorNuevoId,
          cambiadoPor: historial.cambiadoPor,
          cambiadoEn: historial.cambiadoEn,
        },
      });
    } catch (error) {
      throw this.traducir(error);
    }
  }

  async listarPorMascota(
    clinicaId: string,
    mascotaId: string,
    tx?: ContextoTransaccion,
  ): Promise<HistorialTutor[]> {
    try {
      const filas = await this.db(tx).mascotaTutorHistorial.findMany({
        where: { clinicaId, mascotaId },
        orderBy: [{ cambiadoEn: 'desc' }, { id: 'asc' }],
      });
      return filas.map((f) => new HistorialTutor(f));
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /** El mensaje de Prisma trae los datos de la consulta: no sale al log. */
  private traducir(error: unknown): Error {
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos del historial de tutor (${motivo})`);
  }
}
