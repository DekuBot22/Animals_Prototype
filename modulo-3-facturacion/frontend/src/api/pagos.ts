// Feature M3-012
import type { medios } from './caja';
import type { FacturaDetalle } from './facturas';
import { peticion } from './http';

export type Medio = keyof typeof medios;
export interface Movimiento {
  pagoId: string;
  tipo: 'PAGO' | 'DEVOLUCION';
  medio: Medio;
  valor: string;
  referencia: string | null;
  recibido: string | null;
  cambio: string | null;
  motivo: string | null;
  devuelto: boolean;
  registradoEn: string;
}
interface Resultado {
  saldo: string;
  estadoPago: string;
}
export type EntradaPago = { valor: string } & (
  | { medio: 'EFECTIVO'; recibido: string }
  | { medio: Exclude<Medio, 'EFECTIVO'>; referencia: string }
);
export function facturaParaCobro(id: string) {
  return peticion<Omit<FacturaDetalle, 'pagos'> & { pagos: Movimiento[] }>(
    '/api/facturas/' + encodeURIComponent(id),
  );
}
export function registrarPago(id: string, sedeId: string, body: EntradaPago) {
  return peticion<Resultado & { pagoId: string; cambio: string | null }>(
    '/api/facturas/' + encodeURIComponent(id) + '/pagos',
    { method: 'POST', sedeId, body },
  );
}
export function devolverPago(id: string, sedeId: string, motivo: string) {
  return peticion<Resultado & { devolucionId: string }>(
    '/api/pagos/' + encodeURIComponent(id) + '/devolucion',
    { method: 'POST', sedeId, body: { motivo } },
  );
}
