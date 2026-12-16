// Feature M3-012
import type { Movimiento, SaldoFactura, SolicitudPago } from '../../../model/caja/pago';
export const REGISTRAR_PAGO = Symbol('REGISTRAR_PAGO');
export type PagoListado = Movimiento & { pagoId: string; devuelto: boolean; registradoEn: string };
export interface RegistrarPagoUseCase {
  registrar(
    facturaId: string,
    entrada: SolicitudPago,
  ): Promise<SaldoFactura & { pagoId: string; cambio: string | null }>;
  devolver(pagoId: string, motivo: unknown): Promise<SaldoFactura & { devolucionId: string }>;
  listar(facturaId: string): Promise<{ items: PagoListado[] }>;
}
