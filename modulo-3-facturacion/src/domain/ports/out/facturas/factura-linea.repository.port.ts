// Feature M3-010
import type { LineaFactura } from '../../../model/facturas/factura';
import type { ContextoTransaccion } from '../transaccion.port';

export const FACTURA_LINEA_REPOSITORY = Symbol('FACTURA_LINEA_REPOSITORY');

export interface FacturaLineaRepositoryPort {
  /** Guarda las líneas en el orden recibido (el de `cargo_id`). */
  insertar(
    clinicaId: string,
    facturaId: string,
    lineas: readonly LineaFactura[],
    tx: ContextoTransaccion,
  ): Promise<void>;
  listar(clinicaId: string, facturaId: string): Promise<LineaFactura[]>;
}
