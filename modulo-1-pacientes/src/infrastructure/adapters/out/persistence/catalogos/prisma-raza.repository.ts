// Feature M1-001
// Acceso a datos de las razas. Todo filtra por `clinicaId`. Nada se borra (BR-002). El nombre es
// único por especie sin distinguir mayúsculas: lo hace cumplir el índice `lower(nombre)` de la
// migración; `existeNombre` lo comprueba antes para dar el aviso sin depender del error de la base.
import { Prisma, type PrismaClient } from '@prisma/client';
import { RazaDuplicadaError } from '../../../../../domain/errors/raza-duplicada.error';
import { Raza } from '../../../../../domain/model/catalogos/raza';
import type { RazaRepositoryPort } from '../../../../../domain/ports/out/catalogos/raza.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaRaza = Prisma.RazaGetPayload<object>;

export function razaDeFila(fila: FilaRaza): Raza {
  return new Raza({
    id: fila.id,
    clinicaId: fila.clinicaId,
    especieId: fila.especieId,
    nombre: fila.nombre,
    activa: fila.activa,
    version: fila.version,
  });
}

function traducirUnicidad(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new RazaDuplicadaError();
  }
  return error;
}

export class PrismaRazaRepository implements RazaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listar(clinicaId: string, tx?: ContextoTransaccion): Promise<Raza[]> {
    const filas = await this.db(tx).raza.findMany({
      where: { clinicaId },
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    });
    return filas.map(razaDeFila);
  }

  async buscar(clinicaId: string, razaId: string, tx?: ContextoTransaccion): Promise<Raza | null> {
    const fila = await this.db(tx).raza.findFirst({ where: { id: razaId, clinicaId } });
    return fila ? razaDeFila(fila) : null;
  }

  async existeNombre(
    clinicaId: string,
    especieId: string,
    nombre: string,
    exceptoRazaId: string | null,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const fila = await this.db(tx).raza.findFirst({
      where: {
        clinicaId,
        especieId,
        nombre: { equals: nombre.trim(), mode: 'insensitive' },
        ...(exceptoRazaId ? { id: { not: exceptoRazaId } } : {}),
      },
      select: { id: true },
    });
    return fila !== null;
  }

  async crear(raza: Raza, tx?: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).raza.create({
        data: {
          id: raza.id,
          clinicaId: raza.clinicaId,
          especieId: raza.especieId,
          nombre: raza.nombre,
          activa: raza.activa,
        },
      });
    } catch (error) {
      throw traducirUnicidad(error);
    }
  }

  async guardar(raza: Raza, tx?: ContextoTransaccion): Promise<boolean> {
    try {
      const resultado = await this.db(tx).raza.updateMany({
        where: { id: raza.id, clinicaId: raza.clinicaId, version: raza.version },
        data: { nombre: raza.nombre, activa: raza.activa, version: { increment: 1 } },
      });
      return resultado.count === 1;
    } catch (error) {
      throw traducirUnicidad(error);
    }
  }
}
