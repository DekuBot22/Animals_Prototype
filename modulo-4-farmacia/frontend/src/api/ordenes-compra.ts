// Feature M4-012
import type { ItemParaRegistrar } from './entradas';
import { peticion } from './http';
import { listarProductos } from './productos';
import { listarProveedores } from './proveedores';

export const ESTADOS_DE_ORDEN = {
  BORRADOR: 'Borrador',
  ENVIADA: 'Enviada',
  RECIBIDA_PARCIAL: 'Recibida en parte',
  RECIBIDA: 'Recibida',
  CANCELADA: 'Cancelada',
};

export type EstadoDeOrden = keyof typeof ESTADOS_DE_ORDEN;

export interface ItemDeBorradorApi {
  productoId: string;
  cantidad: string;
  costoEstimado?: string;
}

export interface BorradorDeOrdenApi {
  sedeId: string;
  proveedorId: string;
  direccionEntrega: string;
  observaciones?: string;
  items: ItemDeBorradorApi[];
}

export interface ItemDeOrdenApi {
  id: string;
  productoId: string;
  productoNombre: string;
  manejaLote: boolean;
  cantidad: string;
  costoEstimado: string | null;
  cantidadRecibida: string;
}

export interface OrdenDeCompraApi {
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
  items: ItemDeOrdenApi[];
}

export interface SugerenciaDeOrdenApi {
  productoId: string;
  nombre: string;
  existencia: string;
  stockMinimo: string;
  cantidadSugerida: string;
}

export interface PaginaDeOrdenes {
  items: OrdenDeCompraApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface FiltroDeOrdenes {
  estado?: EstadoDeOrden;
  proveedorId?: string;
  desde?: string;
  hasta?: string;
  pagina?: number;
}

export type RecepcionApi = { documentoProveedor: string; items: ItemParaRegistrar[] };

const RUTA = '/api/ordenes-compra';

export const listarOrdenes = (filtro: FiltroDeOrdenes) =>
  peticion<PaginaDeOrdenes>(RUTA, { consulta: { ...filtro } });

export const sugerirOrden = (proveedorId: string, sedeId: string) =>
  peticion<{ items: SugerenciaDeOrdenApi[] }>(`${RUTA}/sugerencia`, {
    consulta: { proveedorId, sedeId },
  });

export const crearOrden = (datos: BorradorDeOrdenApi) =>
  peticion<{ ordenId: string; estado: 'BORRADOR'; version: number }>(RUTA, {
    method: 'POST',
    body: datos,
  });

export const editarOrden = (orden: OrdenDeCompraApi, datos: BorradorDeOrdenApi) =>
  peticion<OrdenDeCompraApi>(`${RUTA}/${orden.ordenId}`, {
    method: 'PUT',
    body: { ...datos, version: orden.version },
  });

export const enviarOrden = (orden: OrdenDeCompraApi, reenviar: boolean) =>
  peticion<{ numero: string; estado: EstadoDeOrden; correoPendiente: boolean }>(
    `${RUTA}/${orden.ordenId}/envio`,
    {
      method: 'POST',
      body: { version: orden.version, ...(reenviar ? { reenviar } : {}) },
    },
  );

export const cancelarOrden = (orden: OrdenDeCompraApi, motivo: string) =>
  peticion<OrdenDeCompraApi>(`${RUTA}/${orden.ordenId}/cancelacion`, {
    method: 'POST',
    body: { motivo, version: orden.version },
  });

export const recibirOrden = (orden: OrdenDeCompraApi, sedeId: string, datos: RecepcionApi) =>
  peticion<{
    entradaId: string;
    estadoOrden: EstadoDeOrden;
    advertencias: { productoId: string; mensaje: string }[];
  }>(`${RUTA}/${orden.ordenId}/recepciones`, { method: 'POST', body: datos, sedeId });

async function cargarPaginas<T>(
  listar: (pagina: number) => Promise<{ items: T[]; total: number }>,
): Promise<T[]> {
  const items: T[] = [];
  for (let pagina = 1; ; pagina += 1) {
    const respuesta = await listar(pagina);
    items.push(...respuesta.items);
    if (!respuesta.items.length || items.length >= respuesta.total) return items;
  }
}

export const proveedoresDeOrdenes = () =>
  cargarPaginas((pagina) => listarProveedores({ pagina, tamanoPagina: 100 }));

export const productosDeOrdenes = () =>
  cargarPaginas((pagina) => listarProductos({ pagina, tamanoPagina: 100 }));
