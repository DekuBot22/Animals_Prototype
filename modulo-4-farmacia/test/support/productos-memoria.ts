// Feature M4-002
// Dobles en memoria de los puertos de productos: las pruebas unitarias y e2e no usan Prisma.
// Reproducen lo que hace la base: filtro por clínica, índice único (clínica, código), control de
// versión (sube en uno al guardar), auditoría y que el historial solo se agrega.
import { CodigoProductoDuplicadoError } from '../../src/domain/errors/codigo-producto-duplicado.error';
import { Producto, type CambioDePrecio } from '../../src/domain/model/catalogo/producto';
import type { StockMinimo } from '../../src/domain/model/catalogo/stock-minimo';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type { MovimientosProductoPort } from '../../src/domain/ports/out/catalogo/movimientos-producto.port';
import type { ProductoPrecioHistorialRepositoryPort } from '../../src/domain/ports/out/catalogo/producto-precio-historial.repository.port';
import type { ProductoSedeRepositoryPort } from '../../src/domain/ports/out/catalogo/producto-sede.repository.port';
import type {
  FiltroDeProductos,
  ProductoRepositoryPort,
} from '../../src/domain/ports/out/catalogo/producto.repository.port';

export class AlmacenProductos {
  productos = new Map<string, Producto>();
  auditoria = new Map<string, { creadoPor: string; actualizadoPor: string }>();
  /** `productoId` → (`sedeId` → mínimo). */
  minimos = new Map<string, Map<string, StockMinimo>>();
  historial: CambioDePrecio[] = [];
  /** Productos que «tienen movimientos» (los crea M4-003; aquí se declaran a mano). */
  conMovimientos = new Set<string>();
  /** Cuántos `guardar` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;
  /** Cuántos `crear` fallan como una carrera: el índice único salta aunque nadie lo vio. */
  carrerasPendientes = 0;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const productos = new Map(this.productos);
    const auditoria = new Map(this.auditoria);
    const minimos = new Map([...this.minimos].map(([k, v]) => [k, new Map(v)]));
    const historial = [...this.historial];
    return () => {
      this.productos = productos;
      this.auditoria = auditoria;
      this.minimos = minimos;
      this.historial = historial;
    };
  }
}

export class ProductosMemoria implements ProductoRepositoryPort {
  constructor(private readonly almacen: AlmacenProductos) {}

  async listar(
    clinicaId: string,
    filtro: FiltroDeProductos,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<Producto>> {
    const q = filtro.q?.toLowerCase();
    const coinciden = [...this.almacen.productos.values()]
      .filter((p) => p.clinicaId === clinicaId)
      .filter((p) => filtro.incluirArchivados || p.activo)
      .filter((p) => !filtro.categoria || p.categoria === filtro.categoria)
      .filter(
        (p) =>
          !q ||
          p.codigo.toLowerCase().includes(q) ||
          p.nombre.toLowerCase().includes(q) ||
          p.presentacion.toLowerCase().includes(q),
      )
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina),
      coinciden.length,
      paginacion,
    );
  }

  async buscar(clinicaId: string, productoId: string): Promise<Producto | null> {
    const p = this.almacen.productos.get(productoId);
    return p && p.clinicaId === clinicaId ? p : null;
  }

  async crear(producto: Producto, creadoPor: string): Promise<void> {
    const repetido = [...this.almacen.productos.values()].some(
      (p) => p.clinicaId === producto.clinicaId && p.codigo === producto.codigo,
    );
    if (repetido || this.almacen.carrerasPendientes > 0) {
      if (this.almacen.carrerasPendientes > 0) this.almacen.carrerasPendientes -= 1;
      throw new CodigoProductoDuplicadoError();
    }
    this.almacen.productos.set(producto.id, producto);
    this.almacen.auditoria.set(producto.id, { creadoPor, actualizadoPor: creadoPor });
  }

  async guardar(producto: Producto, actualizadoPor: string): Promise<boolean> {
    if (this.almacen.conflictosPendientes > 0) {
      this.almacen.conflictosPendientes -= 1;
      return false;
    }
    const actual = this.almacen.productos.get(producto.id);
    if (!actual || actual.clinicaId !== producto.clinicaId || actual.version !== producto.version) {
      return false;
    }
    this.almacen.productos.set(
      producto.id,
      new Producto({ ...producto, version: producto.version + 1 }),
    );
    const aud = this.almacen.auditoria.get(producto.id);
    this.almacen.auditoria.set(producto.id, {
      creadoPor: aud?.creadoPor ?? actualizadoPor,
      actualizadoPor,
    });
    return true;
  }
}

export class ProductoSedeMemoria implements ProductoSedeRepositoryPort {
  constructor(private readonly almacen: AlmacenProductos) {}

  async listarDe(clinicaId: string, productoIds: string[]): Promise<Map<string, StockMinimo[]>> {
    const resultado = new Map<string, StockMinimo[]>();
    for (const id of productoIds) {
      const producto = this.almacen.productos.get(id);
      const lista = this.almacen.minimos.get(id);
      if (producto?.clinicaId === clinicaId && lista) resultado.set(id, [...lista.values()]);
    }
    return resultado;
  }

  async definir(clinicaId: string, productoId: string, minimos: StockMinimo[]): Promise<void> {
    if (this.almacen.productos.get(productoId)?.clinicaId !== clinicaId) return;
    const lista = this.almacen.minimos.get(productoId) ?? new Map<string, StockMinimo>();
    for (const m of minimos) lista.set(m.sedeId, m);
    this.almacen.minimos.set(productoId, lista);
  }
}

export class HistorialPreciosMemoria implements ProductoPrecioHistorialRepositoryPort {
  constructor(private readonly almacen: AlmacenProductos) {}

  async registrar(cambio: CambioDePrecio): Promise<void> {
    this.almacen.historial.push(cambio);
  }

  async listar(clinicaId: string, productoId: string): Promise<CambioDePrecio[]> {
    // Con el reloj fijo todas las filas comparten hora: el orden de inserción desempata (en la base
    // real las horas difieren; el desempate por id solo evita un orden indefinido).
    return this.almacen.historial
      .map((cambio, orden) => ({ cambio, orden }))
      .filter(({ cambio: c }) => c.clinicaId === clinicaId && c.productoId === productoId)
      .sort(
        (a, b) =>
          b.cambio.cambiadoEn.getTime() - a.cambio.cambiadoEn.getTime() || b.orden - a.orden,
      )
      .map(({ cambio }) => cambio);
  }
}

export class MovimientosMemoria implements MovimientosProductoPort {
  constructor(private readonly almacen: AlmacenProductos) {}

  async tieneMovimientos(_clinicaId: string, productoId: string): Promise<boolean> {
    return this.almacen.conMovimientos.has(productoId);
  }
}
