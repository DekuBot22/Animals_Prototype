// Feature M4-009
// Lectura y actualización de las recetas por dispensar con Prisma Client tipado, siempre con `clinicaId`.
// `bloquear` toma la fila de la receta con `SELECT ... FOR UPDATE` (la única consulta cruda: Prisma Client
// no expresa el candado de fila) y después lee la receta con sus ítems, así que ve lo que dejó
// pendiente otra entrega que acaba de terminar. Cantidades como texto decimal.
import { Prisma, type PrismaClient } from '@prisma/client';
import {
  ItemPorDispensar,
  RecetaDispensar,
  type EstadoDeReceta,
  type TipoDocumentoTutor,
} from '../../../../../domain/model/dispensacion/receta-dispensar';
import { Decimales } from '../../../../../domain/model/shared/decimal-texto';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  EntregaDeItem,
  FiltroDeRecetas,
  RecetaParaDispensarRepositoryPort,
  ResumenDeReceta,
} from '../../../../../domain/ports/out/dispensacion/receta-para-dispensar.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaReceta = Prisma.RecetaPorDispensarGetPayload<{ include: { items: true } }>;

const aYmd = (fecha: Date): string => fecha.toISOString().slice(0, 10);

export function recetaDeFila(fila: FilaReceta): RecetaDispensar {
  const items = [...fila.items]
    .sort((a, b) => a.orden - b.orden)
    .map(
      (i) =>
        new ItemPorDispensar({
          id: i.id,
          itemId: i.itemId,
          recetaId: i.recetaId,
          clinicaId: i.clinicaId,
          orden: i.orden,
          productoId: i.productoId,
          descripcion: i.descripcion,
          unidad: i.unidad,
          indicaciones: i.indicaciones,
          cantidadPrescrita: i.cantidadPrescrita.toFixed(2),
          cantidadDispensada: i.cantidadDispensada.toFixed(2),
        }),
    );
  return new RecetaDispensar({
    id: fila.id,
    clinicaId: fila.clinicaId,
    codigo: fila.codigo,
    sedeEmisionId: fila.sedeEmisionId,
    atencionId: fila.atencionId,
    mascotaId: fila.mascotaId,
    mascotaNombre: fila.mascotaNombre,
    especieCodigo: fila.especieCodigo,
    tutorId: fila.tutorId,
    tutorNombre: fila.tutorNombre,
    tutorTipoDocumento: fila.tutorTipoDocumento as TipoDocumentoTutor,
    tutorNumeroDocumento: fila.tutorNumeroDocumento,
    veterinarioNombre: fila.veterinarioNombre,
    tarjetaProfesional: fila.tarjetaProfesional,
    emitidaEn: fila.emitidaEn,
    venceEn: aYmd(fila.venceEn),
    recibidaEn: fila.recibidaEn,
    items,
    estado: fila.estado as EstadoDeReceta,
  });
}

export class PrismaRecetaParaDispensarRepository implements RecetaParaDispensarRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listar(
    clinicaId: string,
    filtro: FiltroDeRecetas,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ResumenDeReceta>> {
    const where: Prisma.RecetaPorDispensarWhereInput = {
      clinicaId,
      estado: filtro.estado ?? { in: ['PENDIENTE', 'PARCIAL'] },
      venceEn: { gte: new Date(`${filtro.noVencidasAl}T00:00:00.000Z`) },
      ...(filtro.q
        ? {
            OR: [
              { codigo: { contains: filtro.q, mode: 'insensitive' } },
              { mascotaNombre: { contains: filtro.q, mode: 'insensitive' } },
              { tutorNumeroDocumento: { contains: filtro.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    try {
      const [filas, total] = await Promise.all([
        this.db().recetaPorDispensar.findMany({
          where,
          include: { items: { select: { seCompraAfuera: true, cantidadPendiente: true } } },
          orderBy: [{ venceEn: 'asc' }, { codigo: 'asc' }, { id: 'asc' }],
          skip: calcularDesplazamiento(paginacion),
          take: paginacion.tamanoPagina,
        }),
        this.db().recetaPorDispensar.count({ where }),
      ]);
      return crearPagina(
        filas.map((f) => ({
          recetaId: f.id,
          codigo: f.codigo,
          estado: f.estado as EstadoDeReceta,
          mascotaNombre: f.mascotaNombre,
          tutorNombre: f.tutorNombre,
          tutorTipoDocumento: f.tutorTipoDocumento,
          tutorNumeroDocumento: f.tutorNumeroDocumento,
          emitidaEn: f.emitidaEn,
          venceEn: aYmd(f.venceEn),
          itemsPorDispensar: f.items.filter(
            (i) => !i.seCompraAfuera && new Decimales(i.cantidadPendiente.toFixed(2)).gt(0),
          ).length,
          itemsCompraAfuera: f.items.filter((i) => i.seCompraAfuera).length,
        })),
        total,
        paginacion,
      );
    } catch (error) {
      throw errorSinDatos(error, 'recetas por dispensar');
    }
  }

  async buscar(clinicaId: string, recetaId: string): Promise<RecetaDispensar | null> {
    return this.leer(clinicaId, recetaId);
  }

  async bloquear(
    clinicaId: string,
    recetaId: string,
    tx: ContextoTransaccion,
  ): Promise<RecetaDispensar | null> {
    try {
      const filas = await this.db(tx).$queryRaw<Array<{ id: string }>>`
        SELECT id::text AS "id"
        FROM receta_por_dispensar
        WHERE clinica_id = ${clinicaId}::uuid AND id = ${recetaId}::uuid
        FOR UPDATE`;
      if (filas.length === 0) return null;
    } catch (error) {
      throw errorSinDatos(error, 'recetas por dispensar');
    }
    return this.leer(clinicaId, recetaId, tx);
  }

  async registrarEntrega(
    clinicaId: string,
    recetaId: string,
    entregas: readonly EntregaDeItem[],
    estado: EstadoDeReceta,
    tx: ContextoTransaccion,
  ): Promise<void> {
    try {
      for (const entrega of entregas) {
        const { count } = await this.db(tx).recetaItemPorDispensar.updateMany({
          where: { id: entrega.itemId, clinicaId, recetaId },
          data: {
            cantidadDispensada: { increment: entrega.cantidad },
            cantidadPendiente: { decrement: entrega.cantidad },
          },
        });
        if (count !== 1) throw new Error('El ítem de la receta no existe en la clínica');
      }
      const { count } = await this.db(tx).recetaPorDispensar.updateMany({
        where: { id: recetaId, clinicaId },
        data: { estado },
      });
      if (count !== 1) throw new Error('La receta no existe en la clínica');
    } catch (error) {
      throw errorSinDatos(error, 'recetas por dispensar');
    }
  }

  private async leer(
    clinicaId: string,
    recetaId: string,
    tx?: ContextoTransaccion,
  ): Promise<RecetaDispensar | null> {
    try {
      const fila = await this.db(tx).recetaPorDispensar.findFirst({
        where: { clinicaId, id: recetaId },
        include: { items: true },
      });
      return fila ? recetaDeFila(fila) : null;
    } catch (error) {
      throw errorSinDatos(error, 'recetas por dispensar');
    }
  }
}
