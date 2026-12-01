// Feature M1-002
// Feature M1-007
// Acceso a datos de los servicios clínicos. Todo filtra por `clinicaId` (aislamiento por clínica).
// Nada se borra (BR-002): no hay ningún `delete`. Todo es Prisma Client tipado; el cambio y el
// control de versión van en una sola sentencia (`updateMany` con `version` en el `where`). Los
// importes salen de `numeric(12,2)` como texto exacto (`Decimal.toFixed(2)`), nunca como `number`.
import { Prisma, type PrismaClient } from '@prisma/client';
import { CodigoServicioDuplicadoError } from '../../../../../domain/errors/codigo-servicio-duplicado.error';
import { PrecioBase } from '../../../../../domain/model/catalogos/precio-base';
import { PreciosPorTamano } from '../../../../../domain/model/catalogos/precios-por-tamano';
import {
  ServicioClinico,
  type CategoriaDeImpuesto,
  type CategoriaDeServicio,
} from '../../../../../domain/model/catalogos/servicio-clinico';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  FiltroDeServicios,
  FiltroDelCatalogo,
  ServicioRepositoryPort,
} from '../../../../../domain/ports/out/catalogos/servicio.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaServicio = Prisma.ServicioGetPayload<object>;

export function servicioDeFila(fila: FilaServicio): ServicioClinico {
  return new ServicioClinico({
    id: fila.id,
    clinicaId: fila.clinicaId,
    codigo: fila.codigo,
    nombre: fila.nombre,
    categoria: fila.categoria as CategoriaDeServicio,
    duracionMin: fila.duracionMin,
    agendable: fila.agendable,
    requiereConsentimiento: fila.requiereConsentimiento,
    precioBase: PrecioBase.de(fila.precioBase.toFixed(2)),
    preciosPorTamano: PreciosPorTamano.de(fila.preciosPorTamano),
    categoriaImpuesto: fila.categoriaImpuesto as CategoriaDeImpuesto,
    activo: fila.activo,
    archivadoEn: fila.archivadoEn,
    version: fila.version,
    actualizadoEn: fila.actualizadoEn,
  });
}

export class PrismaServicioRepository implements ServicioRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listar(
    clinicaId: string,
    filtro: FiltroDeServicios,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<ServicioClinico>> {
    const where: Prisma.ServicioWhereInput = {
      clinicaId,
      ...(filtro.incluirArchivados ? {} : { archivadoEn: null }),
      ...(filtro.categoria ? { categoria: filtro.categoria } : {}),
      ...(filtro.q
        ? {
            OR: [
              { nombre: { contains: filtro.q, mode: 'insensitive' } },
              { codigo: { contains: filtro.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [filas, total] = await Promise.all([
      this.db(tx).servicio.findMany({
        where,
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
        skip: calcularDesplazamiento(paginacion),
        take: paginacion.tamanoPagina,
      }),
      this.db(tx).servicio.count({ where }),
    ]);
    return crearPagina(filas.map(servicioDeFila), total, paginacion);
  }

  async listarActivos(
    clinicaId: string,
    filtro: FiltroDelCatalogo,
    tx?: ContextoTransaccion,
  ): Promise<ServicioClinico[]> {
    const filas = await this.db(tx).servicio.findMany({
      where: {
        clinicaId,
        activo: true,
        archivadoEn: null,
        ...(filtro.agendable === undefined ? {} : { agendable: filtro.agendable }),
        ...(filtro.categoria ? { categoria: filtro.categoria } : {}),
        ...(filtro.q
          ? {
              OR: [
                { nombre: { contains: filtro.q, mode: 'insensitive' } },
                { codigo: { contains: filtro.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    });
    return filas.map(servicioDeFila);
  }

  async buscar(
    clinicaId: string,
    servicioId: string,
    tx?: ContextoTransaccion,
  ): Promise<ServicioClinico | null> {
    const fila = await this.db(tx).servicio.findFirst({ where: { id: servicioId, clinicaId } });
    return fila ? servicioDeFila(fila) : null;
  }

  async buscarNoArchivado(
    clinicaId: string,
    servicioId: string,
    tx?: ContextoTransaccion,
  ): Promise<ServicioClinico | null> {
    const fila = await this.db(tx).servicio.findFirst({
      where: { id: servicioId, clinicaId, archivadoEn: null },
    });
    return fila ? servicioDeFila(fila) : null;
  }

  async crear(
    servicio: ServicioClinico,
    creadoPor: string,
    tx?: ContextoTransaccion,
  ): Promise<void> {
    try {
      await this.db(tx).servicio.create({
        data: {
          id: servicio.id,
          clinicaId: servicio.clinicaId,
          codigo: servicio.codigo,
          nombre: servicio.nombre,
          categoria: servicio.categoria,
          duracionMin: servicio.duracionMin,
          agendable: servicio.agendable,
          requiereConsentimiento: servicio.requiereConsentimiento,
          precioBase: servicio.precioBase.valor,
          preciosPorTamano: servicio.preciosPorTamano.aObjeto(),
          categoriaImpuesto: servicio.categoriaImpuesto,
          activo: servicio.activo,
          archivadoEn: servicio.archivadoEn,
          creadoPor,
          actualizadoPor: creadoPor,
        },
      });
    } catch (error) {
      // Dos altas con el mismo código en carrera llegan como violación del índice único parcial.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new CodigoServicioDuplicadoError();
      }
      throw error;
    }
  }

  async guardar(
    servicio: ServicioClinico,
    actualizadoPor: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await this.db(tx).servicio.updateMany({
      where: {
        id: servicio.id,
        clinicaId: servicio.clinicaId,
        version: servicio.version,
        archivadoEn: null,
      },
      data: {
        nombre: servicio.nombre,
        categoria: servicio.categoria,
        duracionMin: servicio.duracionMin,
        agendable: servicio.agendable,
        requiereConsentimiento: servicio.requiereConsentimiento,
        precioBase: servicio.precioBase.valor,
        preciosPorTamano: servicio.preciosPorTamano.aObjeto(),
        categoriaImpuesto: servicio.categoriaImpuesto,
        activo: servicio.activo,
        archivadoEn: servicio.archivadoEn,
        actualizadoPor,
        version: { increment: 1 },
      },
    });
    return resultado.count === 1;
  }
}
