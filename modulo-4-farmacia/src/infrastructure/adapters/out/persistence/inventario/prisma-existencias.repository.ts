// Feature M4-004
// Lectura de existencias con Prisma Client tipado, siempre con `clinicaId` (y `sedeId` en lotes y
// mínimos). Solo productos ACTIVOS. Tres consultas por página (productos, lotes y mínimos de esos
// productos en la sede), sin N+1; la cantidad viaja como texto.
import { Prisma, type PrismaClient } from '@prisma/client';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  ExistenciasRepositoryPort,
  FiltroDeExistencias,
  ProductoConLotes,
} from '../../../../../domain/ports/out/inventario/existencias.repository.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { loteDeFila } from './prisma-lote.repository';

export class PrismaExistenciasRepository implements ExistenciasRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private condicion(clinicaId: string, filtro: FiltroDeExistencias): Prisma.ProductoWhereInput {
    const donde: Prisma.ProductoWhereInput = { clinicaId, estado: 'ACTIVO' };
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
    sedeId: string,
    filtro: FiltroDeExistencias,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ProductoConLotes>> {
    const where = this.condicion(clinicaId, filtro);
    try {
      const [filas, total] = await Promise.all([
        this.prisma.producto.findMany({
          where,
          orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
          skip: calcularDesplazamiento(paginacion),
          take: paginacion.tamanoPagina,
          select: { id: true, codigo: true, nombre: true, unidad: true },
        }),
        this.prisma.producto.count({ where }),
      ]);
      return crearPagina(await this.completar(clinicaId, sedeId, filas), total, paginacion);
    } catch (error) {
      throw errorSinDatos(error, 'existencias');
    }
  }

  async listarTodos(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeExistencias,
  ): Promise<ProductoConLotes[]> {
    try {
      const filas = await this.prisma.producto.findMany({
        where: this.condicion(clinicaId, filtro),
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
        select: { id: true, codigo: true, nombre: true, unidad: true },
      });
      return await this.completar(clinicaId, sedeId, filas);
    } catch (error) {
      throw errorSinDatos(error, 'existencias');
    }
  }

  private async completar(
    clinicaId: string,
    sedeId: string,
    filas: Array<{ id: string; codigo: string; nombre: string; unidad: string }>,
  ): Promise<ProductoConLotes[]> {
    if (filas.length === 0) return [];
    const productoIds = filas.map((f) => f.id);
    const [lotes, minimos] = await Promise.all([
      this.prisma.lote.findMany({
        where: {
          clinicaId,
          sedeId,
          productoId: { in: productoIds },
          cantidadDisponible: { not: 0 },
        },
      }),
      this.prisma.productoSede.findMany({
        where: { clinicaId, sedeId, productoId: { in: productoIds } },
        select: { productoId: true, stockMinimo: true },
      }),
    ]);
    const lotesDe = new Map<string, ReturnType<typeof loteDeFila>[]>();
    for (const fila of lotes) {
      const lista = lotesDe.get(fila.productoId) ?? [];
      lista.push(loteDeFila(fila));
      lotesDe.set(fila.productoId, lista);
    }
    const minimoDe = new Map(minimos.map((m) => [m.productoId, m.stockMinimo.toFixed(2)]));
    return filas.map((f) => ({
      productoId: f.id,
      codigo: f.codigo,
      nombre: f.nombre,
      unidad: f.unidad,
      stockMinimo: minimoDe.get(f.id) ?? '0.00',
      lotes: lotesDe.get(f.id) ?? [],
    }));
  }
}
