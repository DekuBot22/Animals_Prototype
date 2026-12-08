// Feature M4-004
// Feature M4-006 (LotesDeSedeMemoria)
// Dobles en memoria de las consultas de existencias y kardex: leen los almacenes que ya llenan los
// dobles de M4-002 y M4-003. Reproducen el filtro por clínica y sede, solo productos activos, lotes
// con saldo distinto de 0 y el orden del kardex del más antiguo al más reciente.
import type { LineaDeKardex } from '../../src/domain/model/inventario/kardex';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import { Decimales } from '../../src/domain/model/shared/decimal-texto';
import type {
  ExistenciasRepositoryPort,
  FiltroDeExistencias,
  ProductoConLotes,
} from '../../src/domain/ports/out/inventario/existencias.repository.port';
import type { Lote } from '../../src/domain/model/inventario/lote';
import type { LotesDeSedeRepositoryPort } from '../../src/domain/ports/out/inventario/lotes-de-sede.repository.port';
import type {
  FiltroDeKardex,
  KardexRepositoryPort,
} from '../../src/domain/ports/out/inventario/kardex.repository.port';
import type { AlmacenInventario } from './inventario-memoria';
import type { AlmacenProductos } from './productos-memoria';

export class ExistenciasMemoria implements ExistenciasRepositoryPort {
  constructor(
    private readonly productos: AlmacenProductos,
    private readonly inventario: AlmacenInventario,
  ) {}

  async listarTodos(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeExistencias,
  ): Promise<ProductoConLotes[]> {
    const q = filtro.q?.toLowerCase();
    return [...this.productos.productos.values()]
      .filter((p) => p.clinicaId === clinicaId && p.activo)
      .filter((p) => !filtro.categoria || p.categoria === filtro.categoria)
      .filter(
        (p) =>
          !q ||
          p.codigo.toLowerCase().includes(q) ||
          p.nombre.toLowerCase().includes(q) ||
          p.presentacion.toLowerCase().includes(q),
      )
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id))
      .map((p) => ({
        productoId: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        unidad: p.unidad,
        stockMinimo: this.productos.minimos.get(p.id)?.get(sedeId)?.stockMinimo ?? '0.00',
        lotes: [...this.inventario.lotes.values()].filter(
          (l) =>
            l.clinicaId === clinicaId &&
            l.sedeId === sedeId &&
            l.productoId === p.id &&
            !new Decimales(l.cantidadDisponible).isZero(),
        ),
      }));
  }

  async listar(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeExistencias,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ProductoConLotes>> {
    const todos = await this.listarTodos(clinicaId, sedeId, filtro);
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      todos.slice(desde, desde + paginacion.tamanoPagina),
      todos.length,
      paginacion,
    );
  }
}

export class KardexMemoria implements KardexRepositoryPort {
  constructor(private readonly inventario: AlmacenInventario) {}

  async listar(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    filtro: FiltroDeKardex,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<LineaDeKardex>> {
    // El orden de inserción desempata movimientos con la misma hora (reloj fijo).
    const coinciden = this.inventario.movimientos
      .map((movimiento, orden) => ({ movimiento, orden }))
      .filter(
        ({ movimiento: m }) =>
          m.clinicaId === clinicaId &&
          m.sedeId === sedeId &&
          m.productoId === productoId &&
          m.ocurridoEn >= filtro.desde &&
          m.ocurridoEn < filtro.hasta &&
          (!filtro.loteId || m.loteId === filtro.loteId),
      )
      .sort(
        (a, b) =>
          a.movimiento.ocurridoEn.getTime() - b.movimiento.ocurridoEn.getTime() ||
          a.orden - b.orden,
      )
      .map(({ movimiento }) => ({
        movimiento,
        codigoLote: this.inventario.lotes.get(movimiento.loteId)?.codigoLote ?? '',
      }));
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina),
      coinciden.length,
      paginacion,
    );
  }
}

/** M4-006: todos los lotes de la sede (en 0 y vencidos incluidos), solo de esa clínica y sede. */
export class LotesDeSedeMemoria implements LotesDeSedeRepositoryPort {
  constructor(private readonly inventario: AlmacenInventario) {}

  async listarDe(
    clinicaId: string,
    sedeId: string,
    productoIds: readonly string[],
  ): Promise<Map<string, Lote[]>> {
    const resultado = new Map<string, Lote[]>();
    for (const l of this.inventario.lotes.values()) {
      if (l.clinicaId !== clinicaId || l.sedeId !== sedeId || !productoIds.includes(l.productoId))
        continue;
      resultado.set(l.productoId, [...(resultado.get(l.productoId) ?? []), l]);
    }
    return resultado;
  }
}
