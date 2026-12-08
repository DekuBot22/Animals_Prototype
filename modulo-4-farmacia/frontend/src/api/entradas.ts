// Feature M4-003
// Feature M4-006
// Cliente de «Entradas de mercancía»: registrar y listar en la sede activa (`X-Sede-Id`) y ver el
// detalle. Cantidades y costos van y vienen como texto decimal, nunca como número.
import { leerSedeActiva } from '../auth/sedeActiva';
import { peticion } from './http';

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

/** Un item de `GET /api/productos` (S-M4-01): productos activos con su existencia en la sede. */
export interface ProductoConExistenciaApi {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: string;
  unidad: string;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: string;
  categoriaImpuesto: string;
  existenciaSede: string;
  lotes: Array<{
    loteId: string;
    codigoLote: string;
    fechaVencimiento: string;
    cantidadDisponible: string;
  }>;
}

interface PaginaDeProductosConExistencia {
  items: ProductoConExistenciaApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

/**
 * Productos entre los que elegir al registrar una entrada: `GET /api/productos` (S-M4-01, M4-006),
 * que sí pueden consultar el auxiliar de farmacia y el administrador. Solo trae productos activos,
 * de la sede activa (`X-Sede-Id`); se piden todas las páginas de 100.
 */
export async function productosParaEntrada(): Promise<ProductoConExistenciaApi[]> {
  const todos: ProductoConExistenciaApi[] = [];
  for (let pagina = 1; ; pagina += 1) {
    const r = await peticion<PaginaDeProductosConExistencia>('/api/productos', {
      sedeId: sede(),
      consulta: { tamanoPagina: 100, pagina },
    });
    todos.push(...r.items);
    if (r.items.length === 0 || todos.length >= r.total) return todos;
  }
}
