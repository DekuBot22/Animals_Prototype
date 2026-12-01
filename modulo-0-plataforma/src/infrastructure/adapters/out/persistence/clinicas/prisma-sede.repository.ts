// Feature M0-003
// Acceso a datos de las sedes. Todo filtra por `clinicaId` (NFR-001). Los dos UPDATE son SQL crudo
// por la misma razón que en M0-002: FR-005 pide la hora de la base de datos (`now()`), que Prisma
// Client no puede escribir en una actualización, y el filtro por versión y el cambio ocurren en
// una sola sentencia. Una sede nunca se borra (BR-002): no hay ningún `delete`.
import { Prisma, type PrismaClient } from '@prisma/client';
import { SedeDuplicadaError } from '../../../../../domain/errors/sede-duplicada.error';
import { Sede } from '../../../../../domain/model/clinicas/sede';
import type {
  SedeLeida,
  SedeRepositoryPort,
} from '../../../../../domain/ports/out/clinicas/sede.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaSede = Prisma.SedeGetPayload<object>;

export function sedeLeidaDeFila(fila: FilaSede): SedeLeida {
  return {
    sede: new Sede({
      id: fila.id,
      clinicaId: fila.clinicaId,
      nombre: fila.nombre,
      direccion: fila.direccion,
      ciudad: fila.ciudad,
      telefono: fila.telefono,
      activa: fila.activa,
      version: fila.version,
    }),
    creadoEn: fila.creadoEn,
    actualizadoEn: fila.actualizadoEn,
  };
}

/**
 * Dos altas o cambios de nombre en carrera llegan como violación del índice único
 * `(clinica_id, lower(nombre))`: se traduce al error de dominio.
 */
export function traducirUnicidadDeSede(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const objetivo = error.meta?.target;
    const texto = Array.isArray(objetivo) ? objetivo.map(String).join(',') : String(objetivo ?? '');
    if (texto.includes('nombre')) return new SedeDuplicadaError();
  }
  return error;
}

export class PrismaSedeRepository implements SedeRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listar(clinicaId: string, tx?: ContextoTransaccion): Promise<SedeLeida[]> {
    const filas = await this.db(tx).sede.findMany({
      where: { clinicaId },
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    });
    return filas.map(sedeLeidaDeFila);
  }

  async buscar(
    clinicaId: string,
    sedeId: string,
    tx?: ContextoTransaccion,
  ): Promise<SedeLeida | null> {
    const fila = await this.db(tx).sede.findFirst({ where: { id: sedeId, clinicaId } });
    return fila ? sedeLeidaDeFila(fila) : null;
  }

  async crear(sede: Sede, actorId: string, tx: ContextoTransaccion): Promise<void> {
    try {
      await clienteDe(tx).sede.create({
        data: {
          id: sede.id,
          clinicaId: sede.clinicaId,
          nombre: sede.nombre,
          direccion: sede.direccion,
          ciudad: sede.ciudad,
          telefono: sede.telefono,
          activa: sede.activa,
          creadoPor: actorId,
          actualizadoPor: actorId,
        },
      });
    } catch (error) {
      throw traducirUnicidadDeSede(error);
    }
  }

  async guardarDatos(sede: Sede, actorId: string, tx: ContextoTransaccion): Promise<boolean> {
    try {
      const filas = await clienteDe(tx).$executeRaw`
        UPDATE sede
           SET nombre = ${sede.nombre},
               direccion = ${sede.direccion},
               ciudad = ${sede.ciudad},
               telefono = ${sede.telefono},
               version = version + 1,
               actualizado_en = now(),
               actualizado_por = ${actorId}::uuid
         WHERE id = ${sede.id}::uuid
           AND clinica_id = ${sede.clinicaId}::uuid
           AND version = ${sede.version}`;
      return filas === 1;
    } catch (error) {
      throw traducirUnicidadDeSede(error);
    }
  }

  async guardarEstado(sede: Sede, actorId: string, tx: ContextoTransaccion): Promise<boolean> {
    const filas = await clienteDe(tx).$executeRaw`
      UPDATE sede
         SET activa = ${sede.activa},
             version = version + 1,
             actualizado_en = now(),
             actualizado_por = ${actorId}::uuid
       WHERE id = ${sede.id}::uuid
         AND clinica_id = ${sede.clinicaId}::uuid
         AND version = ${sede.version}`;
    return filas === 1;
  }

  async contarUsuariosQueQuedanSinSedes(
    clinicaId: string,
    sedeId: string,
    tx: ContextoTransaccion,
  ): Promise<number> {
    // Los usuarios activos de la clínica con esta sede, y las sedes de cada uno con su estado.
    const usuarios = await clienteDe(tx).usuario.findMany({
      where: { clinicaId, activo: true, sedes: { some: { sedeId } } },
      select: { sedes: { select: { sedeId: true, sede: { select: { activa: true } } } } },
    });
    return usuarios.filter(
      (u) => !u.sedes.some((vinculo) => vinculo.sedeId !== sedeId && vinculo.sede.activa),
    ).length;
  }
}
