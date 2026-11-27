// Feature M0-001
import { describe, expect, it } from 'vitest';
import { aTextoOpcional, esCorreoValido, esZonaHorariaValida, validarContrasenaNueva } from './validaciones';

describe('validaciones', () => {
  it('contraseña: 10+ caracteres, letra y número', () => {
    expect(validarContrasenaNueva('corta1')).not.toBeNull();
    expect(validarContrasenaNueva('sololetrasaaaa')).not.toBeNull();
    expect(validarContrasenaNueva('1234567890123')).not.toBeNull();
    expect(validarContrasenaNueva('Clave12345')).toBeNull();
  });
  it('correo y zona IANA', () => {
    expect(esCorreoValido(' a@b.co ')).toBe(true);
    expect(esCorreoValido('a@b')).toBe(false);
    expect(esZonaHorariaValida('America/Bogota')).toBe(true);
    expect(esZonaHorariaValida('Marte/Olimpo')).toBe(false);
    expect(esZonaHorariaValida('')).toBe(false);
  });
  it('texto opcional vacío se omite', () => {
    expect(aTextoOpcional('  ')).toBeUndefined();
    expect(aTextoOpcional(' x ')).toBe('x');
  });
});
