// Feature M4-003
// Cliente de «Entradas de mercancía»: registrar y listar en la sede activa (`X-Sede-Id`) y ver el
// detalle. Cantidades y costos van y vienen como texto decimal, nunca como número.
import { leerSedeActiva } from '../auth/sedeActiva';
import { peticion } from './http';
import { listarProductos, type ProductoApi } from './productos';

export interface LoteResultanteApi {
  productoId: string;
  loteId: string;
  cantidadDisponible: string;
}

export interface EntradaRegistradaApi {
  entradaId: string;
  lotes: LoteResultanteApi[];
}

export interface EntradaApi {
  entradaId: string;
  sedeId: string;
  proveedorId: string;
  proveedor: string;
  documentoProveedor: string;
  observaciones: string | null;
  /** ISO 8601 con el offset de la zona de la clínica. */
  recibidaEn: string;
  recibidaPor: string;
  totalItems: number;
  valorTotal: string;
}

export interface ItemDeEntradaApi {
  itemId: string;
  productoId: string;
  productoCodigo: string;
  productoNombre: string;
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`; nulo en el lote técnico. */
  fechaVencimiento: string | null;
  cantidad: string;
  costoUnitario: string;
  subtotal: string;
}

export interface EntradaDetalleApi extends EntradaApi {
  items: ItemDeEntradaApi[];
}

export interface PaginaDeEntradas {
  items: EntradaApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface FiltroDeEntradas {
  desde?: string;
  hasta?: string;
  proveedorId?: string;
  pagina?: number;
  tamanoPagina?: number;
}

export interface ItemParaRegistrar {
  productoId: string;
  codigoLote?: string;
  fechaVencimiento?: string;
  cantidad: string;
  costoUnitario: string;
}

export interface CuerpoDeEntrada {
  proveedorId: string;
  documentoProveedor: string;
  items: ItemParaRegistrar[];
  observaciones?: string;
}

const sede = () => leerSedeActiva() ?? undefined;

export const listarEntradas = (filtro: FiltroDeEntradas = {}) =>
  peticion<PaginaDeEntradas>('/api/entradas', {
    sedeId: sede(),
    consulta: {
      desde: filtro.desde || undefined,
      hasta: filtro.hasta || undefined,
      proveedorId: filtro.proveedorId || undefined,
      pagina: filtro.pagina,
      tamanoPagina: filtro.tamanoPagina,
    },
  });

export const registrarEntrada = (datos: CuerpoDeEntrada) =>
  peticion<EntradaRegistradaApi>('/api/entradas', { method: 'POST', sedeId: sede(), body: datos });

export const detalleDeEntrada = (entradaId: string) =>
  peticion<EntradaDetalleApi>(`/api/entradas/${entradaId}`);

/**
 * Productos entre los que elegir al registrar una entrada. Hoy usa el catálogo de M4-002
 * (`GET /admin/productos`, solo administrador); cuando M4-006 ofrezca `GET /api/productos` para el
 * auxiliar de farmacia, solo cambia esta función.
 */
export const productosParaEntrada = (): Promise<ProductoApi[]> =>
  listarProductos({ tamanoPagina: 100 }).then((p) => p.items);
