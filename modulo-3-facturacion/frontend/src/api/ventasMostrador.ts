// Feature M3-008
import type { AdquirienteOtro } from './facturas';
import { peticion } from './http';

export interface ProductoVenta {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  precioBase: string;
  unidad: string;
  existenciaSede: string;
  requiereReceta: boolean;
}
export interface VentaRegistrada {
  ventaId: string;
  factura: { facturaId: string; numero: string; total: string; saldo: string };
  advertencias: { productoId: string; codigo: 'EXISTENCIA_INSUFICIENTE' }[];
}
export function buscarProductos(sedeId: string, q: string) {
  return peticion<{ items: ProductoVenta[] }>('/api/farmacia/productos', {
    sedeId,
    consulta: { q, soloConExistencia: false },
  });
}
export function registrarVenta(
  sedeId: string,
  items: { productoId: string; cantidad: string }[],
  adquiriente: AdquirienteOtro | { tipo: 'CONSUMIDOR_FINAL' },
) {
  return peticion<VentaRegistrada>('/api/ventas-mostrador', {
    method: 'POST',
    sedeId,
    body: { items, adquiriente },
  });
}
