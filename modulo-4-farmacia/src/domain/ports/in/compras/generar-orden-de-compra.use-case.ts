// Feature M4-012
import type {
  AdvertenciaDeRecepcion,
  BorradorDeOrden,
  EstadoDeOrden,
  ItemDeOrden,
} from '../../../model/compras/orden-compra';
import type { ComandoDeEntrada } from '../../../model/inventario/entrada-mercancia';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { Pagina } from '../../../model/shared/paginacion';

export interface SugerenciaDeCompra {
  productoId: string;
  nombre: string;
  existencia: string;
  stockMinimo: string;
  cantidadSugerida: string;
}

export interface OrdenDeCompraVista {
  ordenId: string;
  sedeId: string;
  proveedorId: string;
  proveedor: string;
  numero: string | null;
  estado: EstadoDeOrden;
  direccionEntrega: string;
  observaciones: string | null;
  motivoCancelacion: string | null;
  correoPendiente: boolean;
  version: number;
  creadaEn: string;
  enviadaEn: string | null;
  items: readonly ItemDeOrden[];
}

export interface ConsultaDeOrdenes {
  proveedorId?: string;
  estado?: EstadoDeOrden;
  desde?: string;
  hasta?: string;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface GenerarOrdenDeCompraUseCase {
  sugerir(
    actor: UsuarioAutenticado,
    proveedorId: string,
    sedeId: string,
  ): Promise<{ items: SugerenciaDeCompra[] }>;
  crear(
    actor: UsuarioAutenticado,
    borrador: BorradorDeOrden,
  ): Promise<{ ordenId: string; estado: 'BORRADOR'; version: number }>;
  editar(
    actor: UsuarioAutenticado,
    ordenId: string,
    borrador: BorradorDeOrden,
    version: number,
  ): Promise<OrdenDeCompraVista>;
  enviar(
    actor: UsuarioAutenticado,
    ordenId: string,
    version: number,
    reenviar?: boolean,
  ): Promise<{ numero: string; estado: EstadoDeOrden; correoPendiente: boolean }>;
  cancelar(
    actor: UsuarioAutenticado,
    ordenId: string,
    motivo: string,
    version: number,
  ): Promise<OrdenDeCompraVista>;
  recibir(
    actor: UsuarioAutenticado,
    sedeId: string,
    ordenId: string,
    recepcion: Pick<ComandoDeEntrada, 'documentoProveedor' | 'items'>,
  ): Promise<{
    entradaId: string;
    estadoOrden: EstadoDeOrden;
    advertencias: AdvertenciaDeRecepcion[];
  }>;
  listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeOrdenes,
  ): Promise<Pagina<OrdenDeCompraVista>>;
}

export const GENERAR_ORDEN_DE_COMPRA_USE_CASE = Symbol('GENERAR_ORDEN_DE_COMPRA_USE_CASE');
