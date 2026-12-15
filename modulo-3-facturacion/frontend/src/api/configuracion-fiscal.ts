// Feature M3-001
import { ErrorApi, peticion } from './http';

export interface Emisor {
  razonSocial: string;
  nit: string;
  digitoVerificacion: string;
  responsableIva: boolean;
  direccion: string;
  ciudad: string;
  telefono: string;
  email: string;
  facturacionElectronicaActiva: boolean;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
  version?: number;
}

export type Categoria = 'GENERAL' | 'REDUCIDA';
export type TipoDocumento = 'FACTURA' | 'NOTA_CREDITO';

export interface Tarifa {
  categoria: Categoria;
  porcentaje: string;
  vigenteDesde: string;
}

export interface AltaNumeracion {
  tipoDocumento: TipoDocumento;
  prefijo: string;
  numeroResolucion?: string;
  fechaResolucion?: string;
  rangoDesde: number;
  rangoHasta: number;
  vigenteDesde?: string;
  vigenteHasta?: string;
  claveTecnica?: string;
}

export interface Numeracion {
  resolucionId: string;
  tipoDocumento: TipoDocumento;
  prefijo: string;
  numeroResolucion: string | null;
  fechaResolucion: string | null;
  rangoDesde: number;
  rangoHasta: number;
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  activa: boolean;
  ultimoNumero: number | null;
  tieneClaveTecnica: boolean;
}

export async function obtenerEmisor(): Promise<Emisor | null> {
  try {
    return await peticion<Emisor>('/admin/configuracion-fiscal');
  } catch (error) {
    if (
      error instanceof ErrorApi &&
      error.status === 404 &&
      error.codigoError === 'CONFIGURACION_FISCAL_NO_ENCONTRADA'
    )
      return null;
    throw error;
  }
}

export function guardarEmisor(body: Emisor) {
  return peticion<Emisor>('/admin/configuracion-fiscal', { method: 'PUT', body });
}

export async function obtenerTarifas() {
  return (await peticion<{ items: Tarifa[] }>('/admin/impuestos')).items;
}

export function guardarTarifa(body: Tarifa) {
  return peticion<Tarifa>('/admin/impuestos', { method: 'POST', body });
}

export async function obtenerNumeraciones() {
  return (await peticion<{ items: Numeracion[] }>('/admin/numeraciones')).items;
}

export function registrarNumeracion(body: AltaNumeracion) {
  return peticion<{ resolucionId: string }>('/admin/numeraciones', { method: 'POST', body });
}
