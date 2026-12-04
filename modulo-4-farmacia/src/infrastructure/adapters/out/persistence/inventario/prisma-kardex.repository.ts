// Feature M4-004
// Lectura del kardex con Prisma Client tipado, siempre con `clinicaId` y `sedeId`. Del más antiguo al
// más reciente (índice `idx_movimiento_kardex`). Cantidades y saldos viajan como texto.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { LineaDeKardex } from '../../../../../domain/model/inventario/kardex';
import {
  MovimientoInventario,
  type OrigenDeMovimiento,
  type TipoDeMovimiento,
} from '../../../../../domain/model/inventario/movimiento-inventario';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  FiltroDeKardex,
  KardexRepositoryPort,
} from '../../../../../domain/ports/out/inventario/kardex.repository.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';

export class PrismaKardexRepository implements KardexRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async listar(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    filtro: FiltroDeKardex,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<LineaDeKardex>> {
    const where: Prisma.MovimientoInventarioWhereInput = {
      clinicaId,
      sedeId,
      productoId,
      ocurridoEn: { gte: filtro.desde, lt: filtro.hasta },
      ...(filtro.loteId ? { loteId: filtro.loteId } : {}),
    };
    try {
      const [filas, total] = await Promise.all([
        this.prisma.movimientoInventario.findMany({
          where,
          orderBy: [{ ocurridoEn: 'asc' }, { registradoEn: 'asc' }, { id: 'asc' }],
          skip: calcularDesplazamiento(paginacion),
          take: paginacion.tamanoPagina,
          include: { lote: { select: { codigoLote: true } } },
        }),
        this.prisma.movimientoInventario.count({ where }),
      ]);
      const items = filas.map((f) => ({
        codigoLote: f.lote.codigoLote,
        movimiento: new MovimientoInventario({
          id: f.id,
          clinicaId: f.clinicaId,
          sedeId: f.sedeId,
          productoId: f.productoId,
          loteId: f.loteId,
          tipo: f.tipo as TipoDeMovimiento,
          cantidad: f.cantidad.toFixed(2),
          saldoLote: f.saldoLote.toFixed(2),
          origenTipo: f.origenTipo as OrigenDeMovimiento,
          origenId: f.origenId,
          origenLineaId: f.origenLineaId,
          referencia: f.referencia,
          costoUnitario: f.costoUnitario === null ? null : f.costoUnitario.toFixed(2),
          ocurridoEn: f.ocurridoEn,
          registradoPor: f.registradoPor,
        }),
      }));
      return crearPagina(items, total, paginacion);
    } catch (error) {
      throw errorSinDatos(error, 'kardex');
    }
  }
}
