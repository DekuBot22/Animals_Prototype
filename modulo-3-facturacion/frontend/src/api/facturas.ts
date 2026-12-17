// Feature M3-010
// Feature M3-014
import { leerSedeActiva } from '../auth/sedeActiva';
import { peticion } from './http';

export interface Pagina<T> {
  items: T[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface CuentaResumen {
  tutorId: string;
  tutorNombre: string | null;
  tutorDocumento: string | null;
  cargosPendientes: number;
  totalEstimado: string;
  hospitalizacionEnCurso: boolean;
}

export interface CargoDeCuenta {
  cargoId: string;
  tipo: string;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  recargoTipo: string | null;
  recargoValor: string | null;
  categoriaImpuesto: string;
  porcentajeImpuesto: string;
  baseEstimada: string;
  impuestoEstimado: string;
  totalEstimado: string;
  fechaServicio: string;
}

export interface GrupoDeCuenta {
  mascota: { mascotaId: string | null; nombre: string | null };
  origen: string;
  origenId: string | null;
  hospitalizacionId: string | null;
  liquidada: boolean;
  cargos: CargoDeCuenta[];
}

export interface Totales {
  subtotal: string;
  totalRecargos: string;
  totalImpuestos: string;
  total: string;
}

export interface CuentaDetalle {
  tutor: {
    tutorId: string;
    nombre: string | null;
    tipoDocumento: string | null;
    numeroDocumento: string | null;
  } | null;
  grupos: GrupoDeCuenta[];
  totales: Totales;
}

export type TipoAdquiriente = 'TUTOR' | 'CONSUMIDOR_FINAL' | 'OTRO';

export interface AdquirienteOtro {
  tipo: 'OTRO';
  tipoDocumento: string;
  numeroDocumento: string;
  nombre: string;
  email?: string;
  direccion?: string;
  ciudad?: string;
}
export type SolicitudAdquiriente =
  | { tipo: 'TUTOR' }
  | { tipo: 'CONSUMIDOR_FINAL' }
  | AdquirienteOtro;

export interface FacturaEmitida extends Totales {
  facturaId: string;
  numero: string;
  saldo: string;
  estadoDian: string;
}

export interface FacturaResumen {
  facturaId: string;
  numero: string;
  emitidaEn: string;
  adquirienteNombre: string;
  adquirienteNumeroDocumento: string;
  total: string;
  saldo: string;
  estado: string;
  estadoPago: string;
  estadoDian: string;
}

export interface LineaFactura {
  cargoId: string;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  recargoTipo: string | null;
  recargoPorcentaje: string | null;
  recargoValor: string | null;
  baseGravable: string;
  categoriaImpuesto: string;
  porcentajeImpuesto: string;
  valorImpuesto: string;
  totalLinea: string;
}

export interface FacturaDetalle extends Totales {
  facturaId: string;
  numero: string;
  sedeId: string;
  emitidaEn: string;
  emisor: {
    razonSocial: string;
    nit: string;
    digitoVerificacion: string;
    direccion: string;
    ciudad: string;
    telefono: string;
    email: string;
  };
  adquiriente: {
    tipo: string;
    tutorId: string | null;
    nombre: string;
    tipoDocumento: string;
    numeroDocumento: string;
    email: string | null;
    direccion: string | null;
    ciudad: string | null;
  };
  lineas: LineaFactura[];
  estado: string;
  estadoPago: string;
  saldo: string;
  cufe: string | null;
  estadoDian: string;
  pagos: unknown[];
  version: number;
  origen: 'CUENTA' | 'VENTA_MOSTRADOR';
  /** La nota crédito que anuló la factura. */
  notaCredito: { notaCreditoId: string; numero: string; facturaReemplazoId: string | null } | null;
  /** La factura anulada a la que reemplaza esta. */
  reemplazaA: { facturaId: string; numero: string } | null;
}

export interface FiltroFacturas {
  q?: string;
  desde?: string;
  hasta?: string;
  estado?: string;
  estadoPago?: string;
  pagina?: number;
}

// Las operaciones de una sede mandan la sede activa de la barra lateral en `X-Sede-Id`.
const sede = () => ({ sedeId: leerSedeActiva() ?? undefined });

export function listarCuentas(q: string, pagina: number) {
  return peticion<Pagina<CuentaResumen>>('/api/cuentas', {
    consulta: { q: q.trim() || undefined, pagina },
    ...sede(),
  });
}
export function obtenerCuenta(tutorId: string) {
  return peticion<CuentaDetalle>('/api/cuentas/' + tutorId, sede());
}
export function emitirFactura(
  tutorId: string,
  cargoIds: string[],
  adquiriente: SolicitudAdquiriente,
) {
  return peticion<FacturaEmitida>('/api/facturas', {
    method: 'POST',
    body: { tutorId, cargoIds, adquiriente },
    ...sede(),
  });
}
export function listarFacturas(filtro: FiltroFacturas) {
  return peticion<Pagina<FacturaResumen>>('/api/facturas', {
    consulta: { ...filtro, q: filtro.q?.trim() || undefined },
  });
}
export function obtenerFactura(facturaId: string) {
  return peticion<FacturaDetalle>('/api/facturas/' + facturaId);
}
export function descartarCargo(cargoId: string, motivo: string) {
  return peticion<{ cargoId: string; estado: string; motivoDescarte: string }>(
    '/api/cargos/' + cargoId + '/descarte',
    { method: 'POST', body: { motivo } },
  );
}
