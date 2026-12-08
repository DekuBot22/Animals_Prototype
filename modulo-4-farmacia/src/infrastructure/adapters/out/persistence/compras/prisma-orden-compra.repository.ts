// Feature M4-012
import { Prisma, type PrismaClient } from '@prisma/client';
import {
  OrdenCompra,
  type DatosOrdenCompra,
  type EstadoDeOrden,
} from '../../../../../domain/model/compras/orden-compra';
import {
  calcularDesplazamiento,
  crearPagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  CambiosDeOrden,
  FiltroDeOrdenes,
  OrdenCompraRepositoryPort,
} from '../../../../../domain/ports/out/compras/orden-compra.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';

const INCLUIR = Prisma.validator<Prisma.OrdenCompraInclude>()({
  proveedor: { select: { razonSocial: true } },
  items: {
    orderBy: [{ producto: { nombre: 'asc' } }, { productoId: 'asc' }],
    include: { producto: { select: { nombre: true, manejaLote: true } } },
  },
});

function aOrden(fila: Prisma.OrdenCompraGetPayload<{ include: typeof INCLUIR }>): OrdenCompra {
  const { proveedor, items, estado, ...datos } = fila;
  return new OrdenCompra(
    { ...datos, estado: estado as EstadoDeOrden, proveedor: proveedor.razonSocial },
    items.map((item) => ({
      id: item.id,
      productoId: item.productoId,
      productoNombre: item.producto.nombre,
      manejaLote: item.producto.manejaLote,
      cantidad: item.cantidad.toFixed(2),
      costoEstimado: item.costoEstimado?.toFixed(2) ?? null,
      cantidadRecibida: item.cantidadRecibida.toFixed(2),
    })),
  );
}

export class PrismaOrdenCompraRepository implements OrdenCompraRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async crear(datos: DatosOrdenCompra, tx: ContextoTransaccion): Promise<void> {
    const { proveedor: _proveedor, ...data } = datos;
    try {
      await clienteDe(tx).ordenCompra.create({ data });
    } catch (error) {
      throw errorSinDatos(error, 'órdenes de compra');
    }
  }

  async bloquear(clinicaId: string, ordenId: string, sedes: string[], tx: ContextoTransaccion) {
    if (sedes.length === 0) return null;
    const db = clienteDe(tx);
    try {
      const filas = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM orden_compra
        WHERE clinica_id = ${clinicaId}::uuid AND id = ${ordenId}::uuid
          AND sede_id = ANY(ARRAY[${Prisma.join(sedes)}]::uuid[])
        FOR UPDATE
      `;
      if (!filas.length) return null;
      const fila = await db.ordenCompra.findUnique({
        where: { clinicaId_id: { clinicaId, id: ordenId } },
        include: INCLUIR,
      });
      return fila && aOrden(fila);
    } catch (error) {
      throw errorSinDatos(error, 'órdenes de compra');
    }
  }

  async guardar(
    clinicaId: string,
    ordenId: string,
    cambios: CambiosDeOrden,
    tx: ContextoTransaccion,
  ) {
    try {
      const { version } = await clienteDe(tx).ordenCompra.update({
        where: { clinicaId_id: { clinicaId, id: ordenId } },
        data: { ...cambios, version: { increment: 1 } },
        select: { version: true },
      });
      return version;
    } catch (error) {
      throw errorSinDatos(error, 'órdenes de compra');
    }
  }

  async cerrarIntentoDeCorreo(
    clinicaId: string,
    ordenId: string,
    intentoHasta: Date,
    entregado: boolean,
  ) {
    try {
      await this.prisma.ordenCompra.updateMany({
        where: { clinicaId, id: ordenId, correoIntentoHasta: intentoHasta, correoPendiente: true },
        data: { correoIntentoHasta: null, correoPendiente: !entregado },
      });
    } catch (error) {
      throw errorSinDatos(error, 'estado del correo de órdenes de compra');
    }
  }

  async listar(clinicaId: string, filtro: FiltroDeOrdenes, paginacion: ParametrosPaginacion) {
    if (!filtro.sedes.length) return crearPagina([], 0, paginacion);
    const where: Prisma.OrdenCompraWhereInput = {
      clinicaId,
      sedeId: { in: filtro.sedes },
      estado: filtro.estado,
      proveedorId: filtro.proveedorId,
      creadoEn: { gte: filtro.desde, lt: filtro.hasta },
    };
    try {
      const [filas, total] = await this.prisma.$transaction(
        [
          this.prisma.ordenCompra.findMany({
            where,
            orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
            skip: calcularDesplazamiento(paginacion),
            take: paginacion.tamanoPagina,
            include: INCLUIR,
          }),
          this.prisma.ordenCompra.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
      return crearPagina(filas.map(aOrden), total, paginacion);
    } catch (error) {
      throw errorSinDatos(error, 'órdenes de compra');
    }
  }
}
