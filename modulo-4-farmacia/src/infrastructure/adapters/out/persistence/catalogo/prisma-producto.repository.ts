// Feature M4-002
// Acceso a datos de los productos. Todo filtra por `clinicaId` (aislamiento por clínica). Nada se
// borra: no hay ningún `delete`. Prisma Client tipado, sin SQL crudo. El cambio y el control de
// versión van en una sola sentencia (`updateMany` con `version` en el `where`). El precio viaja como
// texto decimal (Prisma lo guarda como `Decimal`), nunca como `number`.
import { Prisma, type PrismaClient } from '@prisma/client';
import { CodigoProductoDuplicadoError } from '../../../../../domain/errors/codigo-producto-duplicado.error';
import {
  PrecioBase,
  Producto,
  type Categoria,
  type CategoriaImpuesto,
  type EstadoDeProducto,
  type Unidad,
} from '../../../../../domain/model/catalogo/producto';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  FiltroDeProductos,
  ProductoRepositoryPort,
} from '../../../../../domain/ports/out/catalogo/producto.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { errorSinDatos, esViolacionDeUnico } from './traduccion-errores-prisma';

type FilaProducto = Prisma.ProductoGetPayload<object>;

export function productoDeFila(fila: FilaProducto): Producto {
  return new Producto({
    id: fila.id,
    clinicaId: fila.clinicaId,
    codigo: fila.codigo,
    nombre: fila.nombre,
    presentacion: fila.presentacion,
    categoria: fila.categoria as Categoria,
    unidad: fila.unidad as Unidad,
    requiereReceta: fila.requiereReceta,
    facturableEnAtencion: fila.facturableEnAtencion,
    manejaLote: fila.manejaLote,
    precioBase: PrecioBase.desdeGuardado(fila.precioBase.toFixed(2)),
    categoriaImpuesto: fila.categoriaImpuesto as CategoriaImpuesto,
    proveedorPreferidoId: fila.proveedorPreferidoId,
    estado: fila.estado as EstadoDeProducto,
    version: fila.version,
    actualizadoEn: fila.actualizadoEn,
  });
}

export class PrismaProductoRepository implements ProductoRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  /** `q` busca en el código, el nombre y la presentación. */
  private condicion(clinicaId: string, filtro: FiltroDeProductos): Prisma.ProductoWhereInput {
    const donde: Prisma.ProductoWhereInput = { clinicaId };
    if (!filtro.incluirArchivados) donde.estado = 'ACTIVO';
    if (filtro.categoria) donde.categoria = filtro.categoria;
    if (filtro.q) {
      donde.OR = [
        { codigo: { contains: filtro.q, mode: 'insensitive' } },
        { nombre: { contains: filtro.q, mode: 'insensitive' } },
        { presentacion: { contains: filtro.q, mode: 'insensitive' } },
      ];
    }
    return donde;
  }

  async listar(
    clinicaId: string,
    filtro: FiltroDeProductos,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<Producto>> {
    const where = this.condicion(clinicaId, filtro);
    const [filas, total] = await this.ejecutar(() =>
      Promise.all([
        this.db(tx).producto.findMany({
          where,
          orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
          skip: calcularDesplazamiento(paginacion),
          take: paginacion.tamanoPagina,
        }),
        this.db(tx).producto.count({ where }),
      ]),
    );
    return crearPagina(filas.map(productoDeFila), total, paginacion);
  }

  async buscar(
    clinicaId: string,
    productoId: string,
    tx?: ContextoTransaccion,
  ): Promise<Producto | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).producto.findFirst({ where: { id: productoId, clinicaId } }),
    );
    return fila ? productoDeFila(fila) : null;
  }

  async crear(producto: Producto, creadoPor: string, tx?: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).producto.create({
        data: {
          id: producto.id,
          clinicaId: producto.clinicaId,
          codigo: producto.codigo,
          ...this.datos(producto),
          creadoPor,
          actualizadoPor: creadoPor,
          ...(producto.actualizadoEn
            ? { creadoEn: producto.actualizadoEn, actualizadoEn: producto.actualizadoEn }
            : {}),
        },
      }),
    );
  }

  async guardar(
    producto: Producto,
    actualizadoPor: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await this.ejecutar(() =>
      this.db(tx).producto.updateMany({
        where: { id: producto.id, clinicaId: producto.clinicaId, version: producto.version },
        data: {
          ...this.datos(producto),
          actualizadoPor,
          ...(producto.actualizadoEn ? { actualizadoEn: producto.actualizadoEn } : {}),
          version: { increment: 1 },
        },
      }),
    );
    return resultado.count === 1;
  }

  private datos(p: Producto) {
    return {
      nombre: p.nombre,
      presentacion: p.presentacion,
      categoria: p.categoria,
      unidad: p.unidad,
      requiereReceta: p.requiereReceta,
      facturableEnAtencion: p.facturableEnAtencion,
      manejaLote: p.manejaLote,
      precioBase: p.precioBase.texto,
      categoriaImpuesto: p.categoriaImpuesto,
      proveedorPreferidoId: p.proveedorPreferidoId,
      estado: p.estado,
    };
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      if (esViolacionDeUnico(error)) throw new CodigoProductoDuplicadoError();
      throw errorSinDatos(error, 'productos');
    }
  }
}
