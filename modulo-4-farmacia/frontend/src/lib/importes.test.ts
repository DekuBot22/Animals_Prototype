// Feature M4-002
import { describe, expect, it } from 'vitest';
import { conDosDecimales, esDecimalValido, formatearCantidad, formatearImporte } from './importes';

describe('importes como texto decimal', () => {
  it('valida decimales >= 0 con hasta 2 decimales', () => {
    for (const ok of ['0', '1200', '1200.5', '1200.50', ' 7.25 '])
      expect(esDecimalValido(ok)).toBe(true);
    for (const mal of ['', '-1', '1.234', '1,5', 'abc', '1.', '.5', '12345678901']) {
      expect(esDecimalValido(mal)).toBe(false);
    }
  });

  it('completa a 2 decimales sin pasar por número', () => {
    expect(conDosDecimales('1200')).toBe('1200.00');
    expect(conDosDecimales('0.1')).toBe('0.10');
    expect(conDosDecimales('9999999999.99')).toBe('9999999999.99');
    expect(conDosDecimales('x')).toBe('x');
  });

  it('muestra con punto de miles y coma decimal', () => {
    expect(formatearImporte('1200.00')).toBe('$ 1.200,00');
    expect(formatearImporte('1450.5')).toBe('$ 1.450,50');
    expect(formatearImporte('0.10')).toBe('$ 0,10');
    expect(formatearImporte('1234567.89')).toBe('$ 1.234.567,89');
  });

  it('muestra cantidades sin ceros sobrantes', () => {
    expect(formatearCantidad('50.00')).toBe('50');
    expect(formatearCantidad('50.50')).toBe('50,5');
    expect(formatearCantidad('1500.25')).toBe('1.500,25');
  });
});
