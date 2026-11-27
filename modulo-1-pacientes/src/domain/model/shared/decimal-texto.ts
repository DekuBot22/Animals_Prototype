// Feature BASE
// Importes, cantidades y porcentajes viajan como texto decimal (`"60000.00"`) y se calculan con
// decimal.js, redondeo half-up a 2 decimales. Nunca se usa `number` para dinero.
import Decimal from 'decimal.js';

export const Decimales = Decimal.clone({ rounding: Decimal.ROUND_HALF_UP });
export type Decimales = InstanceType<typeof Decimales>;

export interface OpcionesDecimal {
  maxDecimales: number;
  /** Acepta 0 (por defecto sí). */
  permitirCero?: boolean;
  permitirNegativo?: boolean;
  minimo?: string;
  maximo?: string;
}

const PATRON_DECIMAL = /^-?\d+(\.\d+)?$/;

export function esDecimalTexto(valor: unknown, opciones: OpcionesDecimal): valor is string {
  if (typeof valor !== 'string' || !PATRON_DECIMAL.test(valor)) return false;
  const decimales = valor.includes('.') ? valor.length - valor.indexOf('.') - 1 : 0;
  if (decimales > opciones.maxDecimales) return false;
  const numero = new Decimales(valor);
  if (numero.isNegative() && !numero.isZero() && !opciones.permitirNegativo) return false;
  if (numero.isZero() && opciones.permitirCero === false) return false;
  if (opciones.minimo !== undefined && numero.lt(opciones.minimo)) return false;
  if (opciones.maximo !== undefined && numero.gt(opciones.maximo)) return false;
  return true;
}

/** Importe: texto decimal con hasta 2 decimales, mayor o igual que 0. */
export function esImporteTexto(valor: unknown): valor is string {
  return esDecimalTexto(valor, { maxDecimales: 2 });
}

/** Cantidad: texto decimal con hasta 2 decimales, mayor que 0. */
export function esCantidadTexto(valor: unknown): valor is string {
  return esDecimalTexto(valor, { maxDecimales: 2, permitirCero: false });
}

/** Porcentaje: texto decimal con hasta 2 decimales entre 0 y 100. */
export function esPorcentajeTexto(valor: unknown): valor is string {
  return esDecimalTexto(valor, { maxDecimales: 2, minimo: '0', maximo: '100' });
}

/** Convierte un texto ya validado a Decimal; lanza si no es un decimal válido. */
export function aDecimal(valor: string): Decimales {
  if (!PATRON_DECIMAL.test(valor)) throw new RangeError(`Decimal inválido: ${valor}`);
  return new Decimales(valor);
}

/** `"60000.00"`: redondeo half-up a 2 decimales y siempre 2 decimales. */
export function formatearImporte(valor: Decimal.Value): string {
  return new Decimales(valor).toDecimalPlaces(2, Decimales.ROUND_HALF_UP).toFixed(2);
}

/** Texto con `decimales` decimales exactos (porcentajes y cantidades), half-up. */
export function formatearDecimal(valor: Decimal.Value, decimales: number): string {
  return new Decimales(valor)
    .toDecimalPlaces(decimales, Decimales.ROUND_HALF_UP)
    .toFixed(decimales);
}
