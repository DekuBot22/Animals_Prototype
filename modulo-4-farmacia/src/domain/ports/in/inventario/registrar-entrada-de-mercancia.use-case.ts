// Feature M4-003
// Feature M4-012
// Puerto de entrada de «Registrar entrada de mercancía». Lo usan el controller de esta feature y,
// después, la recepción de órdenes de compra (M4-012): por eso `registrar` recibe la sede y no la lee
// de ninguna petición. Nombres de la vista: los de la pantalla; importes como texto decimal.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { ComandoDeEntrada } from '../../../model/inventario/entrada-mercancia';
import type { Pagina } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../../out/transaccion.port';

export type { ComandoDeEntrada };

export interface ContextoDeRecepcionDeOrden {
  ordenCompraId: string;
  tx: ContextoTransaccion;
}

export interface LoteResultante {
  productoId: string;
  loteId: string;
  /** Existencia del lote tras la entrada (texto decimal). */
  cantidadDisponible: string;
}

export interface EntradaRegistrada {
  entradaId: string;
  lotes: LoteResultante[];
}

export interface ConsultaDeEntradas {
  /** `YYYY-MM-DD`, día local de la clínica. */
  desde?: unknown;
  hasta?: unknown;
  proveedorId?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface EntradaVista {
  entradaId: string;
  sedeId: string;
  proveedorId: string;
  proveedor: string;
  documentoProveedor: string;
  observaciones: string | null;
  /** Con el offset de la zona de la clínica. */
  recibidaEn: string;
  recibidaPor: string;
  totalItems: number;
  /** Suma de cantidad × costo de los ítems (texto decimal, 2 decimales). */
  valorTotal: string;
}

export interface ItemDeEntradaVista {
  itemId: string;
  productoId: string;
  productoCodigo: string;
  productoNombre: string;
  loteId: string;
  codigoLote: string;
  fechaVencimiento: string | null;
  cantidad: string;
  costoUnitario: string;
  subtotal: string;
}

export interface EntradaDetalleVista extends EntradaVista {
  items: ItemDeEntradaVista[];
}

export interface RegistrarEntradaDeMercanciaUseCase {
  /** `sedeId` debe estar entre las sedes del actor. Todo o nada: un ítem rechazado no deja nada. */
  registrar(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: ComandoDeEntrada,
    recepcionDeOrden?: ContextoDeRecepcionDeOrden,
  ): Promise<EntradaRegistrada>;

  listar(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeEntradas,
  ): Promise<Pagina<EntradaVista>>;

  /** 404 si no existe, es de otra clínica o de una sede que el actor no tiene. */
  detalle(actor: UsuarioAutenticado, entradaId: string): Promise<EntradaDetalleVista>;
}

export const REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE = Symbol(
  'REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE',
);
