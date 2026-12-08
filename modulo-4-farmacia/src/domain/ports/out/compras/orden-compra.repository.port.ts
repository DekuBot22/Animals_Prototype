// Feature M4-012
import type {
  DatosOrdenCompra,
  EstadoDeOrden,
  OrdenCompra,
} from '../../../model/compras/orden-compra';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface FiltroDeOrdenes {
  sedes: string[];
  estado?: EstadoDeOrden;
  proveedorId?: string;
  desde?: Date;
  hasta?: Date;
}

export type CambiosDeOrden = Partial<
  Omit<DatosOrdenCompra, 'id' | 'clinicaId' | 'version' | 'proveedor' | 'creadoEn' | 'creadoPor'>
>;

export interface OrdenCompraRepositoryPort {
  crear(datos: DatosOrdenCompra, tx: ContextoTransaccion): Promise<void>;
  /** Bloquea la cabecera y después lee sus ítems, en la misma transacción. */
  bloquear(
    clinicaId: string,
    ordenId: string,
    sedes: string[],
    tx: ContextoTransaccion,
  ): Promise<OrdenCompra | null>;
  guardar(
    clinicaId: string,
    ordenId: string,
    cambios: CambiosDeOrden,
    tx: ContextoTransaccion,
  ): Promise<number>;
  cerrarIntentoDeCorreo(
    clinicaId: string,
    ordenId: string,
    intentoHasta: Date,
    entregado: boolean,
  ): Promise<void>;
  listar(
    clinicaId: string,
    filtro: FiltroDeOrdenes,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<OrdenCompra>>;
}

export const ORDEN_COMPRA_REPOSITORY_PORT = Symbol('ORDEN_COMPRA_REPOSITORY_PORT');
