// Feature M3-010
// Feature M3-012
// Feature M3-014
import type { Pagina } from '../../../model/shared/paginacion';

export const FACTURAR_CUENTA = Symbol('FACTURAR_CUENTA');

export interface CuentaResumenRespuesta {
  tutorId: string;
  tutorNombre: string | null;
  /** Tipo y número del documento, por ejemplo `CC 0010823`. */
  tutorDocumento: string | null;
  cargosPendientes: number;
  totalEstimado: string;
  hospitalizacionEnCurso: boolean;
}

export interface CargoDeCuentaRespuesta {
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

export interface GrupoDeCuentaRespuesta {
  mascota: { mascotaId: string | null; nombre: string | null };
  origen: string;
  origenId: string | null;
  hospitalizacionId: string | null;
  liquidada: boolean;
  cargos: CargoDeCuentaRespuesta[];
}

export interface CuentaDetalleRespuesta {
  tutor: {
    tutorId: string;
    nombre: string | null;
    tipoDocumento: string | null;
    numeroDocumento: string | null;
  } | null;
  grupos: GrupoDeCuentaRespuesta[];
  totales: { subtotal: string; totalRecargos: string; totalImpuestos: string; total: string };
}

export interface SolicitudFactura {
  tutorId: string;
  cargoIds: string[];
  /** Objeto crudo de la petición; el caso de uso lo valida. */
  adquiriente?: unknown;
}

export interface FacturaEmitidaRespuesta {
  facturaId: string;
  numero: string;
  subtotal: string;
  totalRecargos: string;
  totalImpuestos: string;
  total: string;
  saldo: string;
  estadoDian: string;
}

export interface FacturaResumenRespuesta {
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

export interface FacturaDetalleRespuesta {
  facturaId: string;
  numero: string;
  /** Una venta de mostrador no libera sus cargos ni se refactura (M3-014). */
  origen: 'CUENTA' | 'VENTA_MOSTRADOR';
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
  lineas: Array<{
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
  }>;
  subtotal: string;
  totalRecargos: string;
  totalImpuestos: string;
  total: string;
  estado: string;
  estadoPago: string;
  saldo: string;
  cufe: string | null;
  estadoDian: string;
  pagos: import('../caja/registrar-pago.use-case').PagoListado[];
  version: number;
  /** La nota crédito que anuló la factura (M3-014). */
  notaCredito: { notaCreditoId: string; numero: string; facturaReemplazoId: string | null } | null;
  /** La factura anulada a la que reemplaza esta (M3-014). */
  reemplazaA: { facturaId: string; numero: string } | null;
}

export interface ConsultaFacturas {
  q?: string;
  desde?: string;
  hasta?: string;
  estado?: string;
  estadoPago?: string;
  pagina?: number;
  tamanoPagina?: number;
}

export interface CargoDescartadoRespuesta {
  cargoId: string;
  estado: 'DESCARTADO';
  motivoDescarte: string;
  descartadoPor: string;
}

export interface FacturarCuentaUseCase {
  listarCuentas(consulta: {
    q?: string;
    pagina?: number;
    tamanoPagina?: number;
  }): Promise<Pagina<CuentaResumenRespuesta>>;
  obtenerCuenta(tutorId: string): Promise<CuentaDetalleRespuesta>;
  emitir(solicitud: SolicitudFactura): Promise<FacturaEmitidaRespuesta>;
  listarFacturas(consulta: ConsultaFacturas): Promise<Pagina<FacturaResumenRespuesta>>;
  obtenerFactura(facturaId: string): Promise<FacturaDetalleRespuesta>;
  descartarCargo(cargoId: string, motivo: unknown): Promise<CargoDescartadoRespuesta>;
}
