// Feature M4-005
// Ajuste de inventario: corrección con motivo y responsable de la existencia de un lote (FR-001 a
// FR-004, BR-001). Aquí viven la validación de lo que llega, el cálculo del conteo físico y la regla
// de que un ajuste negativo no deja el lote por debajo de cero. Un ajuste no se edita ni se borra:
// se compensa con otro. Cantidades como texto decimal, sumas con decimal.js (sin `number`).
import { AjusteExcedeExistenciaError } from '../../errors/ajuste-excede-existencia.error';
import { CantidadInvalidaError } from '../../errors/cantidad-invalida.error';
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { Decimales, esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { TipoDeMovimiento } from './movimiento-inventario';

export const TIPOS_DE_AJUSTE = ['POSITIVO', 'NEGATIVO'] as const;
export type TipoDeAjuste = (typeof TIPOS_DE_AJUSTE)[number];

export const MOTIVOS_DE_AJUSTE = [
  'CONTEO_FISICO',
  'VENCIMIENTO',
  'DANO',
  'PERDIDA',
  'DEVOLUCION_CLIENTE',
  'CORRECCION',
  'OTRO',
] as const;
export type MotivoDeAjuste = (typeof MOTIVOS_DE_AJUSTE)[number];

/** Texto del motivo para el kardex y la pantalla. */
export const ETIQUETA_MOTIVO: Record<MotivoDeAjuste, string> = {
  CONTEO_FISICO: 'Conteo físico',
  VENCIMIENTO: 'Vencimiento',
  DANO: 'Daño',
  PERDIDA: 'Pérdida',
  DEVOLUCION_CLIENTE: 'Devolución del cliente',
  CORRECCION: 'Corrección',
  OTRO: 'Otro',
};

export const LARGO_MAXIMO_OBSERVACION = 500;
/** Tope de `NUMERIC(12,2)`. */
export const CANTIDAD_MAXIMA = '9999999999.99';

export interface ComandoDeAjuste {
  productoId?: unknown;
  loteId?: unknown;
  tipo?: unknown;
  cantidad?: unknown;
  cantidadContada?: unknown;
  motivo?: unknown;
  observacion?: unknown;
}

/** Lo que pidió el auxiliar, ya validado: o una cantidad con tipo, o un conteo físico. */
export interface AjusteValidado {
  productoId: string;
  loteId: string;
  motivo: MotivoDeAjuste;
  observacion: string | null;
  /** Ajuste directo: tipo y cantidad > 0. */
  directo: { tipo: TipoDeAjuste; cantidad: string } | null;
  /** Conteo físico: lo contado en el estante (>= 0); el sistema calcula la diferencia. */
  cantidadContada: string | null;
}

const vacio = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/**
 * Valida forma y valores. Faltas de datos primero (`DATOS_INVALIDOS`, todas juntas con su campo);
 * después las cantidades (`CANTIDAD_INVALIDA`). Lo que depende del lote (la diferencia del conteo,
 * el saldo) se resuelve después con `resolverAjuste`.
 */
export function validarAjuste(comando: ComandoDeAjuste): AjusteValidado {
  const problemas: DetalleError[] = [];
  const malas: DetalleError[] = [];

  const productoId = comando.productoId;
  if (typeof productoId !== 'string' || !PATRON_UUID.test(productoId)) {
    problemas.push({ campo: 'productoId', problema: 'Debe ser el identificador de un producto' });
  }
  const loteId = comando.loteId;
  if (typeof loteId !== 'string' || !PATRON_UUID.test(loteId)) {
    problemas.push({ campo: 'loteId', problema: 'Debe ser el identificador de un lote' });
  }

  let motivo: MotivoDeAjuste | null = null;
  if (
    typeof comando.motivo !== 'string' ||
    !(MOTIVOS_DE_AJUSTE as readonly string[]).includes(comando.motivo)
  ) {
    problemas.push({
      campo: 'motivo',
      problema: `El motivo es obligatorio: ${MOTIVOS_DE_AJUSTE.join(', ')}`,
    });
  } else {
    motivo = comando.motivo as MotivoDeAjuste;
  }

  let observacion: string | null = null;
  if (!vacio(comando.observacion)) {
    if (typeof comando.observacion !== 'string') {
      problemas.push({ campo: 'observacion', problema: 'Debe ser un texto' });
    } else {
      observacion = comando.observacion.trim();
      if (observacion.length > LARGO_MAXIMO_OBSERVACION) {
        problemas.push({
          campo: 'observacion',
          problema: `Máximo ${LARGO_MAXIMO_OBSERVACION} caracteres`,
        });
      }
    }
  }
  if (motivo === 'OTRO' && observacion === null) {
    problemas.push({ campo: 'observacion', problema: 'El motivo «Otro» exige una observación' });
  }

  const hayConteo = !vacio(comando.cantidadContada);
  const hayDirecto = !vacio(comando.tipo) || !vacio(comando.cantidad);
  let directo: AjusteValidado['directo'] = null;
  let contada: string | null = null;
  if (hayConteo && hayDirecto) {
    problemas.push({
      campo: 'cantidadContada',
      problema: 'Indique la cantidad contada, o el tipo y la cantidad del ajuste, pero no ambos',
    });
  } else if (hayConteo) {
    if (motivo !== null && motivo !== 'CONTEO_FISICO') {
      problemas.push({
        campo: 'motivo',
        problema: 'Un conteo físico se registra con el motivo «Conteo físico»',
      });
    }
    if (
      !esDecimalTexto(comando.cantidadContada, { maxDecimales: 2, maximo: CANTIDAD_MAXIMA }) ||
      typeof comando.cantidadContada !== 'string'
    ) {
      malas.push({
        campo: 'cantidadContada',
        problema: 'Debe ser un texto decimal de 0 en adelante con máximo 2 decimales',
      });
    } else {
      contada = formatearDecimal(comando.cantidadContada, 2);
    }
  } else if (hayDirecto) {
    let tipo: TipoDeAjuste | null = null;
    if (
      typeof comando.tipo !== 'string' ||
      !(TIPOS_DE_AJUSTE as readonly string[]).includes(comando.tipo)
    ) {
      problemas.push({ campo: 'tipo', problema: 'Debe ser POSITIVO o NEGATIVO' });
    } else {
      tipo = comando.tipo as TipoDeAjuste;
    }
    if (
      !esDecimalTexto(comando.cantidad, {
        maxDecimales: 2,
        permitirCero: false,
        maximo: CANTIDAD_MAXIMA,
      }) ||
      typeof comando.cantidad !== 'string'
    ) {
      malas.push({
        campo: 'cantidad',
        problema: 'Debe ser un texto decimal mayor que 0 con máximo 2 decimales',
      });
    } else if (tipo !== null) {
      directo = { tipo, cantidad: formatearDecimal(comando.cantidad, 2) };
    }
  } else {
    problemas.push({
      campo: 'cantidadContada',
      problema: 'Indique la cantidad contada, o el tipo y la cantidad del ajuste',
    });
  }

  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  if (malas.length > 0) throw new CantidadInvalidaError(malas);
  return {
    productoId: productoId as string,
    loteId: loteId as string,
    motivo: motivo as MotivoDeAjuste,
    observacion,
    directo,
    cantidadContada: contada,
  };
}

/** Lo que se aplicará al lote. */
export interface AjusteResuelto {
  tipo: TipoDeAjuste;
  /** Siempre > 0. */
  cantidad: string;
  cantidadContada: string | null;
  /** Existencia del lote después del ajuste (>= 0 si el ajuste es negativo). */
  saldoEsperado: string;
}

/**
 * Cruza el ajuste con la existencia que tiene el lote en este instante (leída con el lote bloqueado).
 * Conteo: la diferencia es lo contado menos lo que dice el sistema; si no hay diferencia no hay
 * nada que ajustar. Negativo: no puede dejar el lote por debajo de cero (FR-003, `AJUSTE_EXCEDE_EXISTENCIA`).
 */
export function resolverAjuste(ajuste: AjusteValidado, saldoActual: string): AjusteResuelto {
  const saldo = new Decimales(saldoActual);
  let tipo: TipoDeAjuste;
  let cantidad: Decimales;
  if (ajuste.cantidadContada !== null) {
    const diferencia = new Decimales(ajuste.cantidadContada).minus(saldo);
    if (diferencia.isZero()) {
      throw new DatosInvalidosError([
        {
          campo: 'cantidadContada',
          problema: 'Lo contado coincide con la existencia del lote: no hay nada que ajustar',
        },
      ]);
    }
    tipo = diferencia.isPositive() ? 'POSITIVO' : 'NEGATIVO';
    cantidad = diferencia.abs();
  } else {
    tipo = ajuste.directo!.tipo;
    cantidad = new Decimales(ajuste.directo!.cantidad);
  }
  const saldoEsperado = tipo === 'POSITIVO' ? saldo.plus(cantidad) : saldo.minus(cantidad);
  if (tipo === 'NEGATIVO' && saldoEsperado.isNegative()) throw new AjusteExcedeExistenciaError();
  return {
    tipo,
    cantidad: formatearDecimal(cantidad, 2),
    cantidadContada: ajuste.cantidadContada,
    saldoEsperado: formatearDecimal(saldoEsperado, 2),
  };
}

/** Cantidad con signo para el kardex: el negativo resta. */
export function cantidadConSigno(tipo: TipoDeAjuste, cantidad: string): string {
  return tipo === 'NEGATIVO' ? new Decimales(cantidad).negated().toFixed(2) : cantidad;
}

export const tipoDeMovimientoDe = (tipo: TipoDeAjuste): TipoDeMovimiento =>
  tipo === 'POSITIVO' ? 'AJUSTE_POSITIVO' : 'AJUSTE_NEGATIVO';

/** Referencia del movimiento en el kardex: deja ver el motivo. */
export const referenciaDeAjuste = (motivo: MotivoDeAjuste): string =>
  `Ajuste · ${ETIQUETA_MOTIVO[motivo]}`;

export interface DatosAjuste {
  id: string;
  clinicaId: string;
  sedeId: string;
  productoId: string;
  loteId: string;
  tipo: TipoDeAjuste;
  cantidad: string;
  cantidadContada: string | null;
  motivo: MotivoDeAjuste;
  observacion: string | null;
  registradoPor: string;
  registradoEn: Date;
}

export class AjusteInventario {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly productoId: string;
  readonly loteId: string;
  readonly tipo: TipoDeAjuste;
  readonly cantidad: string;
  readonly cantidadContada: string | null;
  readonly motivo: MotivoDeAjuste;
  readonly observacion: string | null;
  readonly registradoPor: string;
  readonly registradoEn: Date;

  constructor(datos: DatosAjuste) {
    if (!esDecimalTexto(datos.cantidad, { maxDecimales: 2, permitirCero: false })) {
      throw new RangeError('La cantidad del ajuste debe ser mayor que 0');
    }
    if (datos.motivo === 'OTRO' && (datos.observacion === null || datos.observacion === '')) {
      throw new RangeError('El motivo OTRO exige observación');
    }
    if (datos.cantidadContada !== null && datos.motivo !== 'CONTEO_FISICO') {
      throw new RangeError('Solo un conteo físico lleva cantidad contada');
    }
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.sedeId = datos.sedeId;
    this.productoId = datos.productoId;
    this.loteId = datos.loteId;
    this.tipo = datos.tipo;
    this.cantidad = formatearDecimal(datos.cantidad, 2);
    this.cantidadContada =
      datos.cantidadContada === null ? null : formatearDecimal(datos.cantidadContada, 2);
    this.motivo = datos.motivo;
    this.observacion = datos.observacion;
    this.registradoPor = datos.registradoPor;
    this.registradoEn = datos.registradoEn;
  }
}
