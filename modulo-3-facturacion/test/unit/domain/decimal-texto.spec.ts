// Feature BASE
import {
  aDecimal,
  esCantidadTexto,
  esDecimalTexto,
  esImporteTexto,
  esPorcentajeTexto,
  formatearDecimal,
  formatearImporte,
} from '../../../src/domain/model/shared/decimal-texto';

describe('decimales en texto', () => {
  it('importe: hasta 2 decimales, no negativo, texto', () => {
    expect(esImporteTexto('60000.00')).toBe(true);
    expect(esImporteTexto('0')).toBe(true);
    expect(esImporteTexto('12.5')).toBe(true);
    expect(esImporteTexto('12.505')).toBe(false);
    expect(esImporteTexto('-1.00')).toBe(false);
    expect(esImporteTexto(60000)).toBe(false);
    expect(esImporteTexto('1e3')).toBe(false);
    expect(esImporteTexto('')).toBe(false);
    expect(esImporteTexto(' 5')).toBe(false);
  });

  it('cantidad: mayor que 0 con hasta 2 decimales', () => {
    expect(esCantidadTexto('0.50')).toBe(true);
    expect(esCantidadTexto('2')).toBe(true);
    expect(esCantidadTexto('0')).toBe(false);
    expect(esCantidadTexto('0.00')).toBe(false);
    expect(esCantidadTexto('1.234')).toBe(false);
  });

  it('porcentaje: entre 0 y 100', () => {
    expect(esPorcentajeTexto('19.00')).toBe(true);
    expect(esPorcentajeTexto('0')).toBe(true);
    expect(esPorcentajeTexto('100')).toBe(true);
    expect(esPorcentajeTexto('100.01')).toBe(false);
    expect(esPorcentajeTexto('-0.5')).toBe(false);
  });

  it('esDecimalTexto admite negativos y límites cuando se pide', () => {
    expect(esDecimalTexto('-5.5', { maxDecimales: 2, permitirNegativo: true })).toBe(true);
    expect(esDecimalTexto('-0', { maxDecimales: 2 })).toBe(true);
    expect(esDecimalTexto('3', { maxDecimales: 0 })).toBe(true);
    expect(esDecimalTexto('3.1', { maxDecimales: 0 })).toBe(false);
    expect(esDecimalTexto('5', { maxDecimales: 2, minimo: '10' })).toBe(false);
    expect(esDecimalTexto('50', { maxDecimales: 2, maximo: '10' })).toBe(false);
  });

  it('formatea con redondeo half-up (no el de punto flotante)', () => {
    expect(formatearImporte('1.005')).toBe('1.01');
    expect(formatearImporte('2.675')).toBe('2.68');
    expect(formatearImporte('0.125')).toBe('0.13');
    expect(formatearImporte(60000)).toBe('60000.00');
    expect(formatearImporte('-1.005')).toBe('-1.01');
    expect(formatearDecimal('19', 2)).toBe('19.00');
    expect(formatearDecimal('1.2345', 3)).toBe('1.235');
  });

  it('suma sin errores de coma flotante', () => {
    expect(formatearImporte(aDecimal('0.10').plus(aDecimal('0.20')))).toBe('0.30');
    expect(() => aDecimal('abc')).toThrow(RangeError);
  });
});
