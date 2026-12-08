// Feature M4-010
// Doble en memoria de `SalidaVentaRepositoryPort`: las pruebas unitarias y e2e no usan Prisma.
// Reproduce el filtro por clínica, la clave natural (clínica, origen VENTA_MOSTRADOR, línea) y la
// selección de lotes candidatos (no técnicos, con existencia, que vencen hoy o después).
import type { Lote } from '../../src/domain/model/inventario/lote';
import { Decimales } from '../../src/domain/model/shared/decimal-texto';
import type { SalidaVentaRepositoryPort } from '../../src/domain/ports/out/inventario/salida-venta.repository.port';
import type { AlmacenInventario } from './inventario-memoria';

export class SalidaVentaMemoria implements SalidaVentaRepositoryPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async existeSalidaDeLinea(clinicaId: string, lineaId: string): Promise<boolean> {
    return this.almacen.movimientos.some(
      (m) =>
        m.clinicaId === clinicaId &&
        m.origenTipo === 'VENTA_MOSTRADOR' &&
        m.origenLineaId === lineaId,
    );
  }

  async listarLotesVigentesConExistencia(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    hoy: string,
  ): Promise<Lote[]> {
    return [...this.almacen.lotes.values()].filter(
      (l) =>
        l.clinicaId === clinicaId &&
        l.sedeId === sedeId &&
        l.productoId === productoId &&
        !l.esTecnico &&
        new Decimales(l.cantidadDisponible).gt(0) &&
        !l.estaVencidoEl(hoy),
    );
  }
}
