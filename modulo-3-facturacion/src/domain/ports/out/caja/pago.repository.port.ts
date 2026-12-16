// Feature M3-012
import type { PagoOriginal } from '../../../model/caja/devolucion';
import type {
  Movimiento,
  MovimientoGuardado,
  FacturaParaPago,
  SaldoFactura,
} from '../../../model/caja/pago';
import type { ContextoTransaccion as Tx } from '../transaccion.port';

export const PAGO_REPOSITORY = Symbol('PAGO_REPOSITORY');
export interface PagoRepositoryPort {
  bloquearCaja(clinicaId: string, cajeroId: string, sedeId: string, tx: Tx): Promise<string | null>;
  bloquearFactura(clinicaId: string, facturaId: string, tx: Tx): Promise<FacturaParaPago | null>;
  original(clinicaId: string, pagoId: string, tx: Tx): Promise<PagoOriginal | null>;
  yaDevuelto(clinicaId: string, pagoId: string, tx: Tx): Promise<boolean>;
  insertar(clinicaId: string, facturaId: string, movimiento: Movimiento, tx: Tx): Promise<string>;
  actualizarSaldo(clinicaId: string, facturaId: string, saldo: SaldoFactura, tx: Tx): Promise<void>;
  existeFactura(clinicaId: string, facturaId: string): Promise<boolean>;
  listar(clinicaId: string, facturaId: string): Promise<MovimientoGuardado[]>;
}
