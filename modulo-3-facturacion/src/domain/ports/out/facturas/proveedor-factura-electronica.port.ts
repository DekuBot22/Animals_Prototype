// Feature M3-013
import type { ContenidoDocumento, RespuestaProveedor } from '../../../model/facturas/transmision';
export const PROVEEDOR_FE = Symbol('PROVEEDOR_FE');
export const CORREO_FACTURA = Symbol('CORREO_FACTURA');
export interface ProveedorFacturaElectronica {
  enviar(contenido: ContenidoDocumento): Promise<RespuestaProveedor>;
}
export class FallaComunicacion extends Error {
  constructor() {
    super('El proveedor de facturación electrónica no respondió.');
  }
}
export interface CorreoFactura {
  enviar(destino: string, contenido: ContenidoDocumento): Promise<void>;
}
