// Feature M3-008
import type { AdvertenciaVenta } from '../../../model/caja/venta-mostrador';
export interface SolicitudVenta {
  items?: unknown;
  adquiriente?: unknown;
}
export interface ResultadoVenta {
  ventaId: string;
  factura: { facturaId: string; numero: string; total: string; saldo: string };
  advertencias: AdvertenciaVenta[];
}
export interface RegistrarVentaDeMostradorUseCase {
  registrar(solicitud: SolicitudVenta): Promise<ResultadoVenta>;
}
export const REGISTRAR_VENTA_DE_MOSTRADOR = Symbol('REGISTRAR_VENTA_DE_MOSTRADOR');
