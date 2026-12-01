// Feature M1-001
// Acceso a datos de las especies. Todo filtra por `clinicaId` (aislamiento por clínica). Nada se
// borra (BR-002): no hay ningún `delete`. Todo es Prisma Client tipado; el cambio y el control de
// versión van en una sola sentencia (`updateMany` con `version` en el `where`).
import { Prisma, type PrismaClient } from '@prisma/client';
import { EspecieDuplicadaError } from '../../../../../domain/errors/especie-duplicada.error';
import { Especie } from '../../../../../domain/model/catalogos/especie';
import type { EspecieRepositoryPort } from '../../../../../domain/ports/out/catalogos/especie.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaEspecie = Prisma.EspecieGetPayload<object>;

export function especieDeFila(fila: FilaEspecie): Especie {
  return new Especie({
    id: fila.id,
    clinicaId: fila.clinicaId,
    codigo: fila.codigo,
    nombre: fila.nombre,
    activa: fila.activa,
    version: fila.version,
  });
}

export class PrismaEspecieRepository implements EspecieRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listar(clinicaId: string, tx?: ContextoTransaccion): Promise<Especie[]> {
    const filas = await this.db(tx).especie.findMany({
      where: { clinicaId },
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    });
    return filas.map(especieDeFila);
  }

  async buscar(
    clinicaId: string,
    especieId: string,
    tx?: ContextoTransaccion,
  ): Promise<Especie | null> {
    const fila = await this.db(tx).especie.findFirst({ where: { id: especieId, clinicaId } });
    return fila ? especieDeFila(fila) : null;
  }

  async crear(especie: Especie, tx?: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).especie.create({
        data: {
          id: especie.id,
          clinicaId: especie.clinicaId,
          codigo: especie.codigo,
          nombre: especie.nombre,
          activa: especie.activa,
        },
      });
    } catch (error) {
      // Dos altas con el mismo código en carrera llegan como violación del índice único.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new EspecieDuplicadaError();
      }
      throw error;
    }
  }

  async guardar(especie: Especie, tx?: ContextoTransaccion): Promise<boolean> {
    const resultado = await this.db(tx).especie.updateMany({
      where: { id: especie.id, clinicaId: especie.clinicaId, version: especie.version },
      data: { nombre: especie.nombre, activa: especie.activa, version: { increment: 1 } },
    });
    return resultado.count === 1;
  }

  async sembrar(especies: Especie[], tx?: ContextoTransaccion): Promise<void> {
    // `skipDuplicates` es `INSERT … ON CONFLICT DO NOTHING` sobre (clinica_id, codigo) y el id.
    await this.db(tx).especie.createMany({
      data: especies.map((e) => ({
        id: e.id,
        clinicaId: e.clinicaId,
        codigo: e.codigo,
        nombre: e.nombre,
        activa: e.activa,
      })),
      skipDuplicates: true,
    });
  }
}
