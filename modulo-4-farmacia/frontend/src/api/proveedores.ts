// Feature M4-001
// Cliente de «Proveedores»: lista (auxiliar de farmacia y administrador) y alta, edición, inactivación
// y reactivación (administrador) en el backend de M4. El NIT va sin puntos y su dígito de
// verificación aparte.
import { peticion } from './http';

export interface ProveedorApi {
  proveedorId: string;
  nit: string;
  digitoVerificacion: string;
  razonSocial: string;
  contacto: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  diasEntrega: number | null;
  activo: boolean;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
}

export interface PaginaDeProveedores {
  items: ProveedorApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface FiltroDeProveedores {
  q?: string;
  /** Sin valor = activos e inactivos. */
  activo?: boolean;
  pagina?: number;
  tamanoPagina?: number;
}

export interface CuerpoDeProveedor {
  nit: string;
  digitoVerificacion: string;
  razonSocial: string;
  contacto: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  diasEntrega: number | null;
}

export const listarProveedores = (filtro: FiltroDeProveedores = {}) =>
  peticion<PaginaDeProveedores>('/api/proveedores', {
    consulta: {
      q: filtro.q || undefined,
      activo: filtro.activo,
      pagina: filtro.pagina,
      tamanoPagina: filtro.tamanoPagina,
    },
  });

export const crearProveedor = (datos: CuerpoDeProveedor) =>
  peticion<{ proveedorId: string; version: number }>('/admin/proveedores', {
    method: 'POST',
    body: datos,
  });

export const editarProveedor = (
  proveedorId: string,
  datos: CuerpoDeProveedor & { activo: boolean; version: number },
) => peticion<ProveedorApi>(`/admin/proveedores/${proveedorId}`, { method: 'PUT', body: datos });
