// Feature M4-007
// Doble en memoria de `SalidaAtencionRepositoryPort`: las pruebas unitarias y e2e no usan Prisma.
// Reproduce el filtro por clínica y la clave natural (clínica, origen ATENCION, línea).
import type { Lote } from '../../src/domain/model/inventario/lote';
import { CODIGO_LOTE_TECNICO } from '../../src/domain/model/inventario/lote';
import type { SalidaAtencionRepositoryPort } from '../../src/domain/ports/out/inventario/salida-atencion.repository.port';
import type { AlmacenInventario } from './inventario-memoria';

export class SalidaAtencionMemoria implements SalidaAtencionRepositoryPort {
  constructor(private readonly almacen: AlmacenInventario) {}

  async existeSalidaDeLinea(clinicaId: string, lineaId: string): Promise<boolean> {
    return this.almacen.movimientos.some(
      (m) =>
        m.clinicaId === clinicaId && m.origenTipo === 'ATENCION' && m.origenLineaId === lineaId,
    );
  }

  async buscarLoteTecnico(
    clinicaId: string,
    sedeId: string,
    productoId: string,
  ): Promise<Lote | null> {
    return (
      [...this.almacen.lotes.values()].find(
        (l) =>
          l.clinicaId === clinicaId &&
          l.sedeId === sedeId &&
          l.productoId === productoId &&
          l.esTecnico &&
          l.codigoLote === CODIGO_LOTE_TECNICO,
      ) ?? null
    );
  }
}
