// Feature M3-010
// Feature M3-013
import type {
  EstadoDian,
  FacturaGuardada,
  FiltroFacturas,
  NuevaFactura,
  ResumenFactura,
} from '../../../model/facturas/factura';
import type { ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export const FACTURA_REPOSITORY = Symbol('FACTURA_REPOSITORY');

export interface FacturaRepositoryPort {
  /** Guarda la factura `EMITIDA` con saldo igual al total; PostgreSQL pone `emitida_en`. */
  insertar(
    factura: NuevaFactura,
    tx: ContextoTransaccion,
  ): Promise<{ facturaId: string; emitidaEn: Date }>;
  buscarPorId(clinicaId: string, facturaId: string): Promise<FacturaGuardada | null>;
  /** Estado DIAN de la factura leído con la transacción del llamador (ve lo aún sin confirmar). */
  estadoDian(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<EstadoDian | null>;
  /** Por emisión descendente y consecutivo descendente. */
  buscar(
    clinicaId: string,
    filtro: FiltroFacturas,
    paginacion: ParametrosPaginacion,
  ): Promise<{ items: ResumenFactura[]; total: number }>;
}
