// Feature M1-002
import { describe, expect, it } from 'vitest';
import { esImporteValido, formatearPesos } from './importes';

describe('formatearPesos', () => {
  it('agrupa miles con punto y omite los decimales en cero', () => {
    expect(formatearPesos('60000.00')).toBe('$ 60.000');
    expect(formatearPesos('1234567890.00')).toBe('$ 1.234.567.890');
    expect(formatearPesos('999')).toBe('$ 999');
    expect(formatearPesos('0.00')).toBe('$ 0');
  });

  it('muestra los centavos con coma y siempre con 2 cifras', () => {
    expect(formatearPesos('65000.50')).toBe('$ 65.000,50');
    expect(formatearPesos('0.5')).toBe('$ 0,50');
    expect(formatearPesos('9999999999.99')).toBe('$ 9.999.999.999,99');
  });

  it('un texto que no es un importe se devuelve tal cual', () => {
    expect(formatearPesos('mucho')).toBe('mucho');
    expect(formatearPesos('')).toBe('');
  });
});

describe('esImporteValido', () => {
  it.each(['0', '60000', '60000.5', '60000.50', ' 10 '])('acepta %p', (valor) => {
    expect(esImporteValido(valor)).toBe(true);
  });
  it.each(['', '-1', '1.234', '1,5', 'abc', '1e3', '.5', '1.'])('rechaza %p', (valor) => {
    expect(esImporteValido(valor)).toBe(false);
  });
});
