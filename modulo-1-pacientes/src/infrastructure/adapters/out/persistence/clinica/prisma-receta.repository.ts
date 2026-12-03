// Feature M1-011
// Acceso a datos de las recetas (sin sus ítems). Prisma Client tipado, sin SQL crudo. Todo filtra por
// `clinicaId`. Una receta EMITIDA no se escribe ni se borra (FR-004): `guardarBorrador`, `emitir` y
// `eliminarBorrador` llevan `estado: 'BORRADOR'` en el `where`. El índice único
// `uq_receta_clinica_atencion` garantiza una receta por atención aunque dos guardados lleguen a la vez.
import { Prisma, type PrismaClient } from '@prisma/client';
import { VersionEnConflictoError } from '../../../../../domain/errors/error-dominio';
import { Receta, type EstadoDeReceta } from '../../../../../domain/model/clinica/receta';
import type { RecetaRepositoryPort } from '../../../../../domain/ports/out/clinica/receta.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaReceta = Prisma.RecetaGetPayload<object>;

const aFecha = (ymd: string | null): Date | null =>
  ymd === null ? null : new Date(`${ymd}T00:00:00.000Z`);

export function recetaDeFila(fila: FilaReceta): Receta {
  return new Receta({
    id: fila.id,
    clinicaId: fila.clinicaId,
    sedeId: fila.sedeId,
    atencionId: fila.atencionId,
    codigo: fila.codigo,
    mascotaId: fila.mascotaId,
    tutorId: fila.tutorId,
    veterinarioId: fila.veterinarioId,
    veterinarioNombre: fila.veterinarioNombre,
    tarjetaProfesional: fila.tarjetaProfesional,
    estado: fila.estado as EstadoDeReceta,
    emitidaEn: fila.emitidaEn,
    venceEnDias: fila.venceEnDias,
    venceEn: fila.venceEn === null ? null : fila.venceEn.toISOString().slice(0, 10),
    observaciones: fila.observaciones,
    version: fila.version,
  });
}

export class PrismaRecetaRepository implements RecetaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async buscarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<Receta | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).receta.findFirst({ where: { clinicaId, atencionId } }),
    );
    return fila ? recetaDeFila(fila) : null;
  }

  async buscar(
    clinicaId: string,
    recetaId: string,
    tx?: ContextoTransaccion,
  ): Promise<Receta | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).receta.findFirst({ where: { id: recetaId, clinicaId } }),
    );
    return fila ? recetaDeFila(fila) : null;
  }

  async crear(receta: Receta, creadoPor: string, tx: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).receta.create({
        data: {
          id: receta.id,
          clinicaId: receta.clinicaId,
          sedeId: receta.sedeId,
          atencionId: receta.atencionId,
          codigo: receta.codigo,
          mascotaId: receta.mascotaId,
          tutorId: receta.tutorId,
          veterinarioId: receta.veterinarioId,
          veterinarioNombre: receta.veterinarioNombre,
          tarjetaProfesional: receta.tarjetaProfesional,
          estado: receta.estado,
          venceEnDias: receta.venceEnDias,
          observaciones: receta.observaciones,
          creadoPor,
          actualizadoPor: creadoPor,
        },
      }),
    );
  }

  async guardarBorrador(
    receta: Receta,
    actualizadoPor: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const { count } = await this.ejecutar(() =>
      this.db(tx).receta.updateMany({
        where: {
          id: receta.id,
          clinicaId: receta.clinicaId,
          estado: 'BORRADOR',
          version: receta.version,
        },
        data: {
          venceEnDias: receta.venceEnDias,
          observaciones: receta.observaciones,
          tarjetaProfesional: receta.tarjetaProfesional,
          version: { increment: 1 },
          actualizadoPor,
          actualizadoEn: new Date(),
        },
      }),
    );
    return count === 1;
  }

  async emitir(receta: Receta, actualizadoPor: string, tx: ContextoTransaccion): Promise<boolean> {
    const { count } = await this.ejecutar(() =>
      this.db(tx).receta.updateMany({
        where: {
          id: receta.id,
          clinicaId: receta.clinicaId,
          estado: 'BORRADOR',
          version: receta.version,
        },
        data: {
          codigo: receta.codigo,
          estado: 'EMITIDA',
          emitidaEn: receta.emitidaEn,
          venceEn: aFecha(receta.venceEn),
          tarjetaProfesional: receta.tarjetaProfesional,
          version: { increment: 1 },
          actualizadoPor,
          actualizadoEn: new Date(),
        },
      }),
    );
    return count === 1;
  }

  async eliminarBorrador(
    clinicaId: string,
    atencionId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const { count } = await this.ejecutar(() =>
      this.db(tx).receta.deleteMany({ where: { clinicaId, atencionId, estado: 'BORRADOR' } }),
    );
    return count > 0;
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /**
   * Una receta repetida en la atención (carrera entre dos guardados) es un conflicto de versión; el
   * resto de fallos de Prisma traen los datos de la consulta y se reemplazan por uno sin ellos.
   */
  private traducir(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new VersionEnConflictoError();
    }
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de las recetas (${motivo})`);
  }
}
