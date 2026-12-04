// Feature M4-002
// Puerto de entrada de «Gestionar productos»: lo que el controller puede pedirle al caso de uso.
// La clínica y las sedes salen del actor (token), nunca de la ruta.
import type {
  Categoria,
  CategoriaImpuesto,
  EstadoDeProducto,
  Unidad,
} from '../../../model/catalogo/producto';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { Pagina } from '../../../model/shared/paginacion';

export interface ProductoVista {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: Categoria;
  unidad: Unidad;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  /** Texto decimal con 2 decimales (`"1200.00"`). */
  precioBase: string;
  categoriaImpuesto: CategoriaImpuesto;
  proveedorPreferidoId: string | null;
  estado: EstadoDeProducto;
  version: number;
  stockMinimo: Array<{ sedeId: string; stockMinimo: string }>;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
}

export interface ConsultaDeProductos {
  q?: unknown;
  categoria?: unknown;
  incluirArchivados?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface CrearProductoComando {
  codigo: unknown;
  nombre: unknown;
  presentacion: unknown;
  categoria: unknown;
  unidad: unknown;
  requiereReceta?: unknown;
  facturableEnAtencion: unknown;
  manejaLote?: unknown;
  precioBase: unknown;
  categoriaImpuesto: unknown;
  proveedorPreferidoId?: unknown;
}

export type EditarProductoComando = Omit<CrearProductoComando, 'codigo'> & { version: number };

export interface ProductoCreado {
  productoId: string;
  version: number;
}

export interface CambioDePrecioVista {
  cambioId: string;
  precioAnterior: string | null;
  precioNuevo: string;
  categoriaImpuestoAnterior: CategoriaImpuesto | null;
  categoriaImpuestoNueva: CategoriaImpuesto;
  cambiadoPor: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  cambiadoEn: string;
}

export interface DefinirStockMinimoComando {
  items: unknown;
  version: number;
}

export interface GestionarProductosUseCase {
  listar(actor: UsuarioAutenticado, consulta: ConsultaDeProductos): Promise<Pagina<ProductoVista>>;
  crear(actor: UsuarioAutenticado, comando: CrearProductoComando): Promise<ProductoCreado>;
  editar(
    actor: UsuarioAutenticado,
    productoId: string,
    comando: EditarProductoComando,
  ): Promise<ProductoVista>;
  archivar(
    actor: UsuarioAutenticado,
    productoId: string,
    comando: { version: number },
  ): Promise<ProductoVista>;
  historialDePrecios(
    actor: UsuarioAutenticado,
    productoId: string,
  ): Promise<{ items: CambioDePrecioVista[] }>;
  definirStockMinimo(
    actor: UsuarioAutenticado,
    productoId: string,
    comando: DefinirStockMinimoComando,
  ): Promise<ProductoVista>;
}

export const GESTIONAR_PRODUCTOS_USE_CASE = Symbol('GESTIONAR_PRODUCTOS_USE_CASE');
