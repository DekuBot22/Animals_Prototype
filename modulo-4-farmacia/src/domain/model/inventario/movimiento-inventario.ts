// Feature M4-003
// Movimiento de inventario (línea del kardex): toda entrada, salida o ajuste, con su origen y el
// saldo resultante del lote (BR-002). Solo se inserta. La cantidad lleva signo.
import { Decimales, esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';

export const TIPOS_DE_MOVIMIENTO = [
  'ENTRADA',
  'SALIDA_ATENCION',
  'SALIDA_DISPENSACION',
  'SALIDA_VENTA',
  'AJUSTE_POSITIVO',
  'AJUSTE_NEGATIVO',
] as const;
export const ORIGENES_DE_MOVIMIENTO = [
  'ENTRADA',
  'ATENCION',
  'DISPENSACION',
  'VENTA_MOSTRADOR',
  'AJUSTE',
] as const;

export type TipoDeMovimiento = (typeof TIPOS_DE_MOVIMIENTO)[number];
export type OrigenDeMovimiento = (typeof ORIGENES_DE_MOVIMIENTO)[number];

const SUMAN: readonly TipoDeMovimiento[] = ['ENTRADA', 'AJUSTE_POSITIVO'];

/** De dónde viene el movimiento; `mover` lo graba en el kardex. */
export interface OrigenMovimiento {
  tipo: TipoDeMovimiento;
  origenTipo: OrigenDeMovimiento;
  origenId: string;
  /** Identifica la línea de origen: junto con el lote hace único el movimiento (idempotencia). */
  origenLineaId: string;
  referencia: string | null;
  /** Solo en entradas; texto decimal >= 0. */
  costoUnitario: string | null;
  ocurridoEn: Date;
  /** Nulo si lo registró un consumidor de eventos. */
  registradoPor: string | null;
}

export interface DatosMovimiento extends OrigenMovimiento {
  id: string;
  clinicaId: string;
  sedeId: string;
  productoId: string;
  loteId: string;
  /** Con signo, 2 decimales. */
  cantidad: string;
  saldoLote: string;
}

/** Invariantes del movimiento: el signo corresponde al tipo, no es cero y el costo es solo de entradas. */
export function validarMovimiento(tipo: TipoDeMovimiento, cantidad: string, costo: string | null) {
  if (!esDecimalTexto(cantidad, { maxDecimales: 2, permitirNegativo: true, permitirCero: false })) {
    throw new RangeError('La cantidad del movimiento debe ser un decimal distinto de 0');
  }
  const suma = new Decimales(cantidad).isPositive();
  if (suma !== SUMAN.includes(tipo)) {
    throw new RangeError(`El signo de la cantidad no corresponde al tipo ${tipo}`);
  }
  if (costo !== null) {
    if (tipo !== 'ENTRADA') throw new RangeError('Solo las entradas llevan costo');
    if (!esDecimalTexto(costo, { maxDecimales: 2 })) throw new RangeError('Costo inválido');
  }
}

export class MovimientoInventario {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly productoId: string;
  readonly loteId: string;
  readonly tipo: TipoDeMovimiento;
  readonly cantidad: string;
  readonly saldoLote: string;
  readonly origenTipo: OrigenDeMovimiento;
  readonly origenId: string;
  readonly origenLineaId: string;
  readonly referencia: string | null;
  readonly costoUnitario: string | null;
  readonly ocurridoEn: Date;
  readonly registradoPor: string | null;

  constructor(datos: DatosMovimiento) {
    validarMovimiento(datos.tipo, datos.cantidad, datos.costoUnitario);
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.sedeId = datos.sedeId;
    this.productoId = datos.productoId;
    this.loteId = datos.loteId;
    this.tipo = datos.tipo;
    this.cantidad = formatearDecimal(datos.cantidad, 2);
    this.saldoLote = formatearDecimal(datos.saldoLote, 2);
    this.origenTipo = datos.origenTipo;
    this.origenId = datos.origenId;
    this.origenLineaId = datos.origenLineaId;
    this.referencia = datos.referencia;
    this.costoUnitario = datos.costoUnitario;
    this.ocurridoEn = datos.ocurridoEn;
    this.registradoPor = datos.registradoPor;
  }
}
