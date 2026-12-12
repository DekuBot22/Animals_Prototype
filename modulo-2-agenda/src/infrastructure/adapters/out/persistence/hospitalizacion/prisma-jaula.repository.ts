// Feature M2-002
// Feature M2-012
import { Injectable } from '@nestjs/common';
import { Prisma, type Jaula as FilaJaula } from '@prisma/client';
import { JaulaDuplicadaError } from '../../../../../domain/errors/jaulas.error';
import {
  Jaula,
  type AreaJaula,
  type CategoriaImpuesto,
  type DatosJaula,
  type EstadoJaula,
  type TamanoJaula,
} from '../../../../../domain/model/hospitalizacion/jaula';
import type {
  FiltroJaulas,
  JaulaRepositoryPort,
} from '../../../../../domain/ports/out/hospitalizacion/jaula.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

type DatosDeFila = Pick<
  FilaJaula,
  | 'id'
  | 'clinicaId'
  | 'sedeId'
  | 'codigo'
  | 'area'
  | 'tamanoMaximo'
  | 'tarifaNoche'
  | 'categoriaImpuesto'
  | 'estado'
  | 'version'
>;

function aDominio(fila: DatosDeFila): Jaula {
  return new Jaula({
    jaulaId: fila.id,
    clinicaId: fila.clinicaId,
    sedeId: fila.sedeId,
    codigo: fila.codigo,
    area: fila.area as AreaJaula,
    tamanoMaximo: fila.tamanoMaximo as TamanoJaula,
    tarifaNoche: fila.tarifaNoche.toFixed(2),
    categoriaImpuesto: fila.categoriaImpuesto as CategoriaImpuesto,
    estado: fila.estado as EstadoJaula,
    version: fila.version,
  });
}

function traducirCodigoDuplicado(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const campos = error.meta?.target;
    // Prisma puede informar el nombre del índice o sus columnas.
    if (
      campos === 'jaula_codigo_activo_uq' ||
      (Array.isArray(campos) && campos.includes('codigo'))
    ) {
      throw new JaulaDuplicadaError();
    }
  }
  throw error;
}

@Injectable()
export class PrismaJaulaRepository implements JaulaRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async sedeActiva(clinicaId: string, sedeId: string): Promise<boolean> {
    const sede = await this.prisma.datosSede.findFirst({
      where: { clinicaId, sedeId, activa: true },
      select: { sedeId: true },
    });
    return sede !== null;
  }

  async listar(
    clinicaId: string,
    { sedeId, incluirArchivadas, area }: FiltroJaulas,
  ): Promise<Jaula[]> {
    const filas = await this.prisma.jaula.findMany({
      where: {
        clinicaId,
        sedeId,
        area,
        estado: incluirArchivadas ? undefined : { not: 'ARCHIVADA' },
      },
      orderBy: [{ codigo: 'asc' }, { id: 'asc' }],
    });
    return filas.map(aDominio);
  }

  async buscar(
    clinicaId: string,
    jaulaId: string,
    tx?: ContextoTransaccion,
  ): Promise<Jaula | null> {
    const db = tx ? clienteDe(tx) : this.prisma;
    const fila = await db.jaula.findFirst({ where: { clinicaId, id: jaulaId } });
    return fila ? aDominio(fila) : null;
  }

  async bloquear(
    clinicaId: string,
    jaulaId: string,
    tx: ContextoTransaccion,
  ): Promise<Jaula | null> {
    const [fila] = await clienteDe(tx).$queryRaw<DatosDeFila[]>`
      SELECT id, clinica_id AS "clinicaId", sede_id AS "sedeId", codigo, area,
             tamano_maximo AS "tamanoMaximo", tarifa_noche AS "tarifaNoche",
             categoria_impuesto AS "categoriaImpuesto", estado, version
      FROM jaula
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${jaulaId}::uuid
      FOR UPDATE
    `;
    return fila ? aDominio(fila) : null;
  }

  async crear(
    clinicaId: string,
    sedeId: string,
    datos: DatosJaula,
    usuarioId: string,
  ): Promise<Jaula> {
    try {
      const fila = await this.prisma.jaula.create({
        data: { ...datos, clinicaId, sedeId, creadoPor: usuarioId, actualizadoPor: usuarioId },
      });
      return aDominio(fila);
    } catch (error) {
      traducirCodigoDuplicado(error);
    }
  }

  async guardar(
    jaula: Jaula,
    versionEsperada: number,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const {
      jaulaId,
      clinicaId,
      codigo,
      area,
      tamanoMaximo,
      tarifaNoche,
      categoriaImpuesto,
      estado,
    } = jaula.datos;
    try {
      const resultado = await clienteDe(tx).jaula.updateMany({
        where: { id: jaulaId, clinicaId, version: versionEsperada, estado: { not: 'ARCHIVADA' } },
        data: {
          codigo,
          area,
          tamanoMaximo,
          tarifaNoche,
          categoriaImpuesto,
          estado,
          actualizadoPor: usuarioId,
          version: { increment: 1 },
        },
      });
      return resultado.count === 1;
    } catch (error) {
      traducirCodigoDuplicado(error);
    }
  }
}
