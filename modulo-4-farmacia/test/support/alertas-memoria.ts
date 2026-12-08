// Feature M4-011
// Feature M4-012
// Dobles en memoria de las alertas: leen los almacenes que ya llenan los dobles de M4-002 y M4-003 y
// reproducen los filtros de candidatos de stock bajo y de lotes de la clínica y sede, y la configuración
// por clínica con su versión (se comprueba y sube junta, como el `updateMany`).
import { Decimales } from '../../src/domain/model/shared/decimal-texto';
import { alertaDeStockBajo } from '../../src/domain/model/inventario/alerta';
import type { ConfiguracionAlertas } from '../../src/domain/model/inventario/configuracion-alertas';
import type {
  AlertasRepositoryPort,
  LoteConProducto,
  ProductoCandidatoStockBajo,
} from '../../src/domain/ports/out/inventario/alertas.repository.port';
import type { ConfiguracionAlertasRepositoryPort } from '../../src/domain/ports/out/inventario/configuracion-alertas.repository.port';
import type { AlmacenInventario } from './inventario-memoria';
import type { AlmacenProductos } from './productos-memoria';

export class AlertasMemoria implements AlertasRepositoryPort {
  /** Cuántas veces el servicio pidió candidatos para cada grupo de alertas. */
  consultas = { candidatosStockBajo: 0, lotesConAlerta: 0 };

  constructor(
    private readonly productos: AlmacenProductos,
    private readonly inventario: AlmacenInventario,
  ) {}

  async candidatosStockBajo(
    clinicaId: string,
    sedeId: string,
    hoy: string,
  ): Promise<ProductoCandidatoStockBajo[]> {
    this.consultas.candidatosStockBajo += 1;
    return [...this.productos.productos.values()]
      .filter((p) => p.clinicaId === clinicaId && p.activo)
      .filter((p) => new Decimales(this.minimoDe(p.id, sedeId)).gt(0))
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id))
      .map((p) => ({
        productoId: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        unidad: p.unidad,
        proveedorPreferidoId: p.proveedorPreferidoId,
        stockMinimo: this.minimoDe(p.id, sedeId),
        lotes: [...this.inventario.lotes.values()].filter(
          (l) =>
            l.clinicaId === clinicaId &&
            l.sedeId === sedeId &&
            l.productoId === p.id &&
            !new Decimales(l.cantidadDisponible).isZero(),
        ),
      }))
      .filter((p) => alertaDeStockBajo(p, p.stockMinimo, p.lotes, hoy) !== null);
  }

  async lotesConAlerta(
    clinicaId: string,
    sedeId: string,
    vencenHasta: string,
  ): Promise<LoteConProducto[]> {
    this.consultas.lotesConAlerta += 1;
    return [...this.inventario.lotes.values()]
      .filter((l) => l.clinicaId === clinicaId && l.sedeId === sedeId)
      .filter((l) => {
        const cantidad = new Decimales(l.cantidadDisponible);
        if (cantidad.isNegative() && !cantidad.isZero()) return true;
        return (
          cantidad.gt(0) &&
          !l.esTecnico &&
          l.fechaVencimiento !== null &&
          l.fechaVencimiento <= vencenHasta
        );
      })
      .flatMap((lote) => {
        const p = this.productos.productos.get(lote.productoId);
        if (!p || p.clinicaId !== clinicaId) return [];
        return [
          {
            lote,
            producto: { productoId: p.id, codigo: p.codigo, nombre: p.nombre, unidad: p.unidad },
          },
        ];
      });
  }

  private minimoDe(productoId: string, sedeId: string): string {
    return this.productos.minimos.get(productoId)?.get(sedeId)?.stockMinimo ?? '0.00';
  }
}

export class ConfiguracionAlertasMemoria implements ConfiguracionAlertasRepositoryPort {
  readonly filas = new Map<string, ConfiguracionAlertas>();

  async buscar(clinicaId: string): Promise<ConfiguracionAlertas | null> {
    const fila = this.filas.get(clinicaId);
    return fila ? { ...fila } : null;
  }

  async crear(configuracion: ConfiguracionAlertas): Promise<boolean> {
    if (this.filas.has(configuracion.clinicaId)) return false;
    this.filas.set(configuracion.clinicaId, { ...configuracion });
    return true;
  }

  async actualizar(
    clinicaId: string,
    diasAvisoVencimiento: number,
    versionEsperada: number,
  ): Promise<boolean> {
    const fila = this.filas.get(clinicaId);
    if (!fila || fila.version !== versionEsperada) return false;
    this.filas.set(clinicaId, { ...fila, diasAvisoVencimiento, version: fila.version + 1 });
    return true;
  }
}
