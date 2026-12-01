// Feature M1-002
// Cliente de «Servicios y tarifas»: servicios clínicos, su precio base y su historial de precios en
// el backend de M1. Los importes viajan como texto decimal ("60000.00"), nunca como número.
import { peticion } from './http';

export const CATEGORIAS = [
  'CONSULTA',
  'URGENCIA',
  'VACUNACION',
  'PROCEDIMIENTO',
  'CIRUGIA',
  'LABORATORIO',
  'IMAGENES',
  'PELUQUERIA',
  'OTRO',
] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export const CATEGORIAS_DE_IMPUESTO = ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'] as const;
export type CategoriaDeImpuesto = (typeof CATEGORIAS_DE_IMPUESTO)[number];

export const TAMANOS = ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE'] as const;
export type Tamano = (typeof TAMANOS)[number];
export type PreciosPorTamano = Partial<Record<Tamano, string>>;

export interface ServicioApi {
  servicioId: string;
  codigo: string;
  nombre: string;
  categoria: Categoria;
  duracionMin: number;
  agendable: boolean;
  requiereConsentimiento: boolean;
  precioBase: string;
  preciosPorTamano: PreciosPorTamano;
  categoriaImpuesto: CategoriaDeImpuesto;
  activo: boolean;
  /** ISO 8601 con el offset de la zona de la clínica; nulo si no está archivado. */
  archivadoEn: string | null;
  version: number;
  actualizadoEn: string | null;
}

export interface PaginaDeServicios {
  items: ServicioApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface HistorialPrecioApi {
  historialId: string;
  precioAnterior: string;
  precioNuevo: string;
  preciosPorTamanoAnterior: PreciosPorTamano;
  preciosPorTamanoNuevo: PreciosPorTamano;
  cambiadoPor: string;
  cambiadoPorNombre: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  cambiadoEn: string | null;
}

export interface FiltroDeServicios {
  q?: string;
  categoria?: string;
  incluirArchivados?: boolean;
  pagina?: number;
  tamanoPagina?: number;
}

export interface CuerpoDeServicio {
  nombre: string;
  categoria: Categoria;
  duracionMin: number;
  agendable: boolean;
  requiereConsentimiento: boolean;
  precioBase: string;
  preciosPorTamano: PreciosPorTamano;
  categoriaImpuesto: CategoriaDeImpuesto;
}

export const listarServicios = (filtro: FiltroDeServicios = {}) =>
  peticion<PaginaDeServicios>('/admin/servicios', {
    consulta: {
      q: filtro.q || undefined,
      categoria: filtro.categoria || undefined,
      incluirArchivados: filtro.incluirArchivados ? true : undefined,
      pagina: filtro.pagina,
      tamanoPagina: filtro.tamanoPagina,
    },
  });

export const crearServicio = (datos: CuerpoDeServicio & { codigo: string }) =>
  peticion<ServicioApi>('/admin/servicios', { method: 'POST', body: datos });

export const editarServicio = (servicioId: string, datos: CuerpoDeServicio & { version: number }) =>
  peticion<ServicioApi>(`/admin/servicios/${servicioId}`, { method: 'PUT', body: datos });

export const archivarServicio = (servicioId: string, version: number) =>
  peticion<ServicioApi>(`/admin/servicios/${servicioId}/archivar`, {
    method: 'PATCH',
    body: { version },
  });

export const historialDePrecios = (servicioId: string) =>
  peticion<{ items: HistorialPrecioApi[] }>(`/admin/servicios/${servicioId}/historial-precios`);
