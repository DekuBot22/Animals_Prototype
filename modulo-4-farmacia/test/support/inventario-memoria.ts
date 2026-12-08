// Feature M4-003
// Feature M4-005 (ajustes en memoria)
// Dobles en memoria de los puertos de inventario: las pruebas unitarias y e2e no usan Prisma.
// Reproducen lo que hace la base: filtro por clínica, el lote único por (clínica, sede, producto,
// código), el incremento de la existencia sin leer antes, el kardex que solo recibe inserciones y
// el movimiento único por (origen, línea, lote).
import type { AjusteInventario } from '../../src/domain/model/inventario/ajuste-inventario';
import type { AjusteInventarioRepositoryPort } from '../../src/domain/ports/out/inventario/ajuste-inventario.repository.port';
import { LoteNoValidoError } from '../../src/domain/errors/lote-no-valido.error';
import type {
  EntradaItem,
  EntradaMercancia,
  ItemDeEntradaLeido,
} from '../../src/domain/model/inventario/entrada-mercancia';
import { Lote } from '../../src/domain/model/inventario/lote';
import {
  MovimientoInventario,
  validarMovimiento,
  type OrigenMovimiento,
} from '../../src/domain/model/inventario/movimiento-inventario';
import { Decimales, formatearDecimal } from '../../src/domain/model/shared/decimal-texto';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type { MovimientosProductoPort } from '../../src/domain/ports/out/catalogo/movimientos-producto.port';
import type { EntradaItemRepositoryPort } from '../../src/domain/ports/out/inventario/entrada-item.repository.port';
import type {
  EntradaMercanciaRepositoryPort,
  FiltroDeEntradas,
} from '../../src/domain/ports/out/inventario/entrada-mercancia.repository.port';
import type { LoteRepositoryPort } from '../../src/domain/ports/out/inventario/lote.repository.port';
import type {
  MovimientoInventarioRepositoryPort,
  ResultadoDeMovimiento,
} from '../../src/domain/ports/out/inventario/movimiento-inventario.repository.port';

export class AlmacenInventario {
  lotes = new Map<string, Lote>();
  /** El kardex: solo crece. */
  movimientos: MovimientoInventario[] = [];
  entradas = new Map<string, EntradaMercancia>();
  items: EntradaItem[] = [];
  ajustes: AjusteInventario[] = [];
  /** Cuántos `crear` de ajustes fallan (para probar que la transacción deshace todo). */
  fallosDeAjustePendientes = 0;
  /** Cuántos `mover` fallan (para probar que la transacción deshace todo). */
  fallosDeMoverPendientes = 0;
  contadorDeIds = 0;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const lotes = new Map(this.lotes);
    const movimientos = [...this.movimientos];
    const entradas = new Map(this.entradas);
    const items = [...this.items];
    const ajustes = [...this.ajustes];
    return () => {
      this.lotes = lotes;
      this.movimientos = movimientos;
      this.entradas = entradas;
      this.items = items;
      this.ajustes = ajustes;
    };
  }

  /** El lote de una sede por su código (atajo de las pruebas). */
  lote(clinicaId: string, sedeId: string, productoId: string, codigo: string): Lote | undefined {
    return [...this.lotes.values()].find(
      (l) =>
        l.clinicaId === clinicaId &&
        l.sedeId === sedeId &&
        l.productoId === productoId &&
        l.codigoLote === codigo,
    );
  }

  /** Siembra un lote con existencia (para escenarios como «el lote AMX0925 tenía 20»). */
  sembrarLote(datos: {
    id: string;
    clinicaId: string;
    sedeId: string;
    productoId: string;
    codigoLote: string;
    fechaVencimiento: string | null;
    cantidadDisponible: string;
    creadoEn?: Date;
  }): Lote {
    const lote = new Lote({
      ...datos,
      esTecnico: datos.fechaVencimiento === null,
      creadoEn: datos.creadoEn ?? new Date('2026-01-01T00:00:00Z'),
    });
    this.lotes.set(lote.id, lote);
    return lote;
  }
}

export class LotesMemoria implements LoteRepositoryPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async asegurar(lote: Lote): Promise<Lote> {
    const existente = this.almacen.lote(
      lote.clinicaId,
      lote.sedeId,
      lote.productoId,
      lote.codigoLote,
    );
    if (existente) return existente;
    this.almacen.lotes.set(lote.id, lote);
    return lote;
  }
}

export class MovimientosInventarioMemoria implements MovimientoInventarioRepositoryPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async mover(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
    cantidadConSigno: string,
    origen: OrigenMovimiento,
  ): Promise<ResultadoDeMovimiento> {
    validarMovimiento(origen.tipo, cantidadConSigno, origen.costoUnitario);
    if (this.almacen.fallosDeMoverPendientes > 0) {
      this.almacen.fallosDeMoverPendientes -= 1;
      throw new Error('Falló el acceso a datos de movimientos de inventario (simulado)');
    }
    const lote = this.almacen.lotes.get(loteId);
    if (
      !lote ||
      lote.clinicaId !== clinicaId ||
      lote.sedeId !== sedeId ||
      lote.productoId !== productoId
    ) {
      throw new LoteNoValidoError();
    }
    const repetido = this.almacen.movimientos.some(
      (m) =>
        m.clinicaId === clinicaId &&
        m.origenTipo === origen.origenTipo &&
        m.origenLineaId === origen.origenLineaId &&
        m.loteId === loteId,
    );
    if (repetido) throw new Error('Movimiento repetido para esa línea de origen (índice único)');
    // Incremento atómico: se suma a lo que hay en este instante, sin que nadie lo lea antes.
    const saldo = formatearDecimal(
      new Decimales(lote.cantidadDisponible).plus(cantidadConSigno),
      2,
    );
    this.almacen.lotes.set(loteId, new Lote({ ...lote, cantidadDisponible: saldo }));
    this.almacen.contadorDeIds += 1;
    const movimiento = new MovimientoInventario({
      ...origen,
      id: `00000000-0000-4000-8000-${String(this.almacen.contadorDeIds).padStart(12, '0')}`,
      clinicaId,
      sedeId,
      productoId,
      loteId,
      cantidad: cantidadConSigno,
      saldoLote: saldo,
    });
    this.almacen.movimientos.push(movimiento);
    return { movimientoId: movimiento.id, saldoLote: saldo };
  }
}

export class EntradasMercanciaMemoria implements EntradaMercanciaRepositoryPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async crear(entrada: EntradaMercancia): Promise<void> {
    this.almacen.entradas.set(entrada.id, entrada);
  }

  async listar(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeEntradas,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<EntradaMercancia>> {
    const coinciden = [...this.almacen.entradas.values()]
      .filter((e) => e.clinicaId === clinicaId && e.sedeId === sedeId)
      .filter((e) => !filtro.proveedorId || e.proveedorId === filtro.proveedorId)
      .filter((e) => !filtro.desde || e.recibidaEn >= filtro.desde)
      .filter((e) => !filtro.hasta || e.recibidaEn < filtro.hasta)
      .sort((a, b) => b.recibidaEn.getTime() - a.recibidaEn.getTime() || b.id.localeCompare(a.id));
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina),
      coinciden.length,
      paginacion,
    );
  }

  async buscar(clinicaId: string, entradaId: string): Promise<EntradaMercancia | null> {
    const e = this.almacen.entradas.get(entradaId);
    return e && e.clinicaId === clinicaId ? e : null;
  }
}

export class EntradaItemsMemoria implements EntradaItemRepositoryPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async crear(item: EntradaItem): Promise<void> {
    this.almacen.items.push(item);
  }

  async listarDe(
    clinicaId: string,
    entradaIds: string[],
  ): Promise<Map<string, ItemDeEntradaLeido[]>> {
    const resultado = new Map<string, ItemDeEntradaLeido[]>();
    for (const item of this.almacen.items) {
      if (item.clinicaId !== clinicaId || !entradaIds.includes(item.entradaId)) continue;
      const lote = this.almacen.lotes.get(item.loteId);
      const lista = resultado.get(item.entradaId) ?? [];
      lista.push({
        ...item,
        codigoLote: lote?.codigoLote ?? '',
        fechaVencimiento: lote?.fechaVencimiento ?? null,
      });
      lista.sort((a, b) => a.orden - b.orden);
      resultado.set(item.entradaId, lista);
    }
    return resultado;
  }
}

/** Lo que consulta M4-002 (caso límite 2): ¿hay movimientos del producto en la clínica? */
export class MovimientosProductoDelKardexMemoria implements MovimientosProductoPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async tieneMovimientos(clinicaId: string, productoId: string): Promise<boolean> {
    return this.almacen.movimientos.some(
      (m) => m.clinicaId === clinicaId && m.productoId === productoId,
    );
  }
}

/** Ajustes en memoria. `bloquearLote` solo lee: en memoria no hay concurrencia real. */
export class AjustesInventarioMemoria implements AjusteInventarioRepositoryPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async bloquearLote(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
  ): Promise<Lote | null> {
    const lote = this.almacen.lotes.get(loteId);
    return lote &&
      lote.clinicaId === clinicaId &&
      lote.sedeId === sedeId &&
      lote.productoId === productoId
      ? lote
      : null;
  }

  async listarLotesDeProducto(
    clinicaId: string,
    sedeId: string,
    productoId: string,
  ): Promise<Lote[]> {
    return [...this.almacen.lotes.values()]
      .filter(
        (l) => l.clinicaId === clinicaId && l.sedeId === sedeId && l.productoId === productoId,
      )
      .sort((a, b) =>
        a.fechaVencimiento === b.fechaVencimiento
          ? a.codigoLote.localeCompare(b.codigoLote)
          : a.fechaVencimiento === null
            ? 1
            : b.fechaVencimiento === null
              ? -1
              : a.fechaVencimiento.localeCompare(b.fechaVencimiento),
      );
  }

  async crear(ajuste: AjusteInventario): Promise<void> {
    if (this.almacen.fallosDeAjustePendientes > 0) {
      this.almacen.fallosDeAjustePendientes -= 1;
      throw new Error('Falló el acceso a datos de ajustes de inventario (simulado)');
    }
    this.almacen.ajustes.push(ajuste);
  }
}
