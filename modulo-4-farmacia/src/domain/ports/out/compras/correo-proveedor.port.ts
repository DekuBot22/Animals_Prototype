// Feature M4-012
export interface MensajeDeOrden {
  destino: string;
  numero: string;
  proveedor: string;
  direccionEntrega: string;
  observaciones: string | null;
  items: readonly { productoNombre: string; cantidad: string; costoEstimado: string | null }[];
}

export interface CorreoProveedor {
  enviar(mensaje: MensajeDeOrden): Promise<void>;
}

export const CORREO_PROVEEDOR = Symbol('CORREO_PROVEEDOR');
