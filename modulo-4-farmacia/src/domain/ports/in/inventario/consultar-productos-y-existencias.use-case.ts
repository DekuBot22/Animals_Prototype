// Feature M4-006
// Puerto de entrada del servicio S-M4-01 «Consultar productos y existencias»: solo lectura, en la
// sede indicada por `X-Sede-Id`. Lo usan M1-008, M3-007 y las pantallas de M4.
import type { Pagina } from '../../../model/shared/paginacion';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface ConsultaDeProductosYExistencias {
  q?: unknown;
  categoria?: unknown;
  soloConExistencia?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface LoteDeProductoVista {
  loteId: string;
  codigoLote: string;
  fechaVencimiento: string;
  cantidadDisponible: string;
}

/** Exactamente los campos de un `items[]` de S-M4-01 (y del detalle). */
export interface ProductoConExistenciaVista {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: string;
  unidad: string;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  /** Texto decimal con 2 decimales. */
  precioBase: string;
  categoriaImpuesto: string;
  existenciaSede: string;
  lotes: LoteDeProductoVista[];
}

export interface ConsultarProductosYExistenciasUseCase {
  /** 400 si algún parámetro no es válido. Solo productos activos de la clínica. */
  consultar(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeProductosYExistencias,
  ): Promise<Pagina<ProductoConExistenciaVista>>;

  /** 404 `PRODUCTO_NO_ENCONTRADO` si no existe en la clínica, está archivado o el id no es un uuid. */
  detalle(
    actor: UsuarioAutenticado,
    sedeId: string,
    productoId: string,
  ): Promise<ProductoConExistenciaVista>;
}

export const CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE = Symbol(
  'CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE',
);
