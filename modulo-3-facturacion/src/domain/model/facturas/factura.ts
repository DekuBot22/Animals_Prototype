// Feature M3-010
// Feature M3-008
import type { TipoRecargo } from '../configuracion/regla-recargo';
import type { CategoriaImpuesto } from '../configuracion/tarifa-impuesto';

export const TIPOS_ADQUIRIENTE = ['TUTOR', 'CONSUMIDOR_FINAL', 'OTRO'] as const;
export type TipoAdquiriente = (typeof TIPOS_ADQUIRIENTE)[number];

export const ESTADOS_FACTURA = ['EMITIDA', 'ANULADA'] as const;
export type EstadoFactura = (typeof ESTADOS_FACTURA)[number];

export const ESTADOS_PAGO = ['PENDIENTE', 'PARCIAL', 'PAGADA'] as const;
export type EstadoPago = (typeof ESTADOS_PAGO)[number];

export type EstadoDian = 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA' | 'FALLIDA';

/** Datos del emisor copiados de la configuración fiscal al emitir (BR-001: no cambian después). */
export interface EmisorFactura {
  razonSocial: string;
  nit: string;
  digitoVerificacion: string;
  direccion: string;
  ciudad: string;
  telefono: string;
  email: string;
}

/** Datos del adquiriente copiados al emitir. */
export interface AdquirienteFactura {
  tipo: TipoAdquiriente;
  /** Solo si el adquiriente es el tutor. */
  tutorId: string | null;
  nombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  email: string | null;
  direccion: string | null;
  ciudad: string | null;
}

/** Línea con el cálculo congelado: no se recalcula aunque cambien las tarifas. */
export interface LineaFactura {
  cargoId: string;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  recargoTipo: TipoRecargo | null;
  recargoPorcentaje: string | null;
  recargoValor: string | null;
  baseGravable: string;
  categoriaImpuesto: CategoriaImpuesto;
  porcentajeImpuesto: string;
  valorImpuesto: string;
  totalLinea: string;
}

export interface TotalesFactura {
  subtotal: string;
  totalRecargos: string;
  totalImpuestos: string;
  total: string;
}

/** Lo que se guarda al emitir. PostgreSQL pone `emitida_en`, el estado inicial y la versión. */
export interface NuevaFactura extends TotalesFactura {
  clinicaId: string;
  sedeId: string;
  numero: string;
  resolucionId: string;
  consecutivo: number;
  origen: 'CUENTA' | 'VENTA_MOSTRADOR';
  emisor: EmisorFactura;
  adquiriente: AdquirienteFactura;
  emitidaPor: string;
}

export interface FacturaGuardada extends TotalesFactura {
  facturaId: string;
  sedeId: string;
  numero: string;
  origen: 'CUENTA' | 'VENTA_MOSTRADOR';
  emisor: EmisorFactura;
  adquiriente: AdquirienteFactura;
  emitidaEn: Date;
  emitidaPor: string;
  estado: EstadoFactura;
  estadoPago: EstadoPago;
  saldo: string;
  cufe: string | null;
  estadoDian: EstadoDian | null;
  version: number;
}

export interface ResumenFactura {
  facturaId: string;
  numero: string;
  emitidaEn: Date;
  adquirienteNombre: string;
  adquirienteNumeroDocumento: string;
  total: string;
  saldo: string;
  estado: EstadoFactura;
  estadoPago: EstadoPago;
  estadoDian: EstadoDian | null;
}

export interface FiltroFacturas {
  q?: string;
  /** Primer instante incluido (inicio del día local de `desde`). */
  desde?: Date;
  /** Primer instante excluido (inicio del día siguiente a `hasta`). */
  hastaExclusivo?: Date;
  estado?: EstadoFactura;
  estadoPago?: EstadoPago;
}
