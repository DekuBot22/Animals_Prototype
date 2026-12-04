// Feature M4-002
// Cliente de «Productos» (administrador): catálogo, alta, edición, archivado, historial de precios y
// stock mínimo por sede, en el backend de M4. El precio y los mínimos son texto decimal (`"1200.00"`),
// nunca números.
import { peticion } from './http';

export const CATEGORIAS = ['MEDICAMENTO', 'VACUNA', 'INSUMO', 'ALIMENTO', 'ACCESORIO'] as const;
export const UNIDADES = [
  'UNIDAD',
  'TABLETA',
  'CAPSULA',
  'AMPOLLA',
  'FRASCO',
  'ML',
  'BOLSA',
  'CAJA',
  'SOBRE',
  'PIPETA',
  'DOSIS',
] as const;
export const CATEGORIAS_DE_IMPUESTO = ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'] as const;

export type Categoria = (typeof CATEGORIAS)[number];
export type Unidad = (typeof UNIDADES)[number];
export type CategoriaImpuesto = (typeof CATEGORIAS_DE_IMPUESTO)[number];

export interface ProductoApi {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: Categoria;
  unidad: Unidad;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: string;
  categoriaImpuesto: CategoriaImpuesto;
  proveedorPreferidoId: string | null;
  estado: 'ACTIVO' | 'ARCHIVADO';
  version: number;
  stockMinimo: Array<{ sedeId: string; stockMinimo: string }>;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
}

export interface PaginaDeProductos {
  items: ProductoApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface FiltroDeProductos {
  q?: string;
  categoria?: Categoria;
  incluirArchivados?: boolean;
  pagina?: number;
  tamanoPagina?: number;
}

export interface CuerpoDeProducto {
  nombre: string;
  presentacion: string;
  categoria: Categoria;
  unidad: Unidad;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: string;
  categoriaImpuesto: CategoriaImpuesto;
  proveedorPreferidoId: string | null;
}

export interface CambioDePrecioApi {
  cambioId: string;
  precioAnterior: string | null;
  precioNuevo: string;
  categoriaImpuestoAnterior: CategoriaImpuesto | null;
  categoriaImpuestoNueva: CategoriaImpuesto;
  cambiadoPor: string;
  cambiadoEn: string;
}

export const listarProductos = (filtro: FiltroDeProductos = {}) =>
  peticion<PaginaDeProductos>('/admin/productos', {
    consulta: {
      q: filtro.q || undefined,
      categoria: filtro.categoria,
      incluirArchivados: filtro.incluirArchivados ? true : undefined,
      pagina: filtro.pagina,
      tamanoPagina: filtro.tamanoPagina,
    },
  });

export const crearProducto = (datos: CuerpoDeProducto & { codigo: string }) =>
  peticion<{ productoId: string; version: number }>('/admin/productos', {
    method: 'POST',
    body: datos,
  });

export const editarProducto = (productoId: string, datos: CuerpoDeProducto & { version: number }) =>
  peticion<ProductoApi>(`/admin/productos/${productoId}`, { method: 'PUT', body: datos });

export const archivarProducto = (productoId: string, version: number) =>
  peticion<ProductoApi>(`/admin/productos/${productoId}/archivar`, {
    method: 'PATCH',
    body: { version },
  });

export const historialDePrecios = (productoId: string) =>
  peticion<{ items: CambioDePrecioApi[] }>(`/admin/productos/${productoId}/historial-precios`);

export const definirStockMinimo = (
  productoId: string,
  items: Array<{ sedeId: string; stockMinimo: string }>,
  version: number,
) =>
  peticion<ProductoApi>(`/admin/productos/${productoId}/stock-minimo`, {
    method: 'PUT',
    body: { items, version },
  });
