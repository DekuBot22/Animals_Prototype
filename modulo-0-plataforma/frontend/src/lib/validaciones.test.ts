// Feature M0-001
import { describe, expect, it } from 'vitest';
import {
  aTextoOpcional,
  esCorreoValido,
  esZonaHorariaValida,
  validarContrasenaNueva,
} from './validaciones';

describe('validaciones', () => {
  it('contraseña: 10+ caracteres, letra y número', () => {
    expect(validarContrasenaNueva('corta1')).not.toBeNull();
    expect(validarContrasenaNueva('sololetrasaaaa')).not.toBeNull();
    expect(validarContrasenaNueva('1234567890123')).not.toBeNull();
    expect(validarContrasenaNueva('Clave12345')).toBeNull();
  });
  it('contraseña: cuenta caracteres como el backend (ContrasenaPolicy), no unidades UTF-16', () => {
    expect(validarContrasenaNueva('abcdefgh1')).not.toBeNull(); // 9 caracteres
    expect(validarContrasenaNueva('abcdefgh12')).toBeNull(); // 10 caracteres exactos
    expect(validarContrasenaNueva('ñandú12345')).toBeNull(); // letras y dígitos fuera de ASCII
    expect(validarContrasenaNueva('abcdefgh١٢')).toBeNull(); // dígitos decimales Unicode
    expect(validarContrasenaNueva('😀😀😀😀😀a1😀😀😀')).toBeNull(); // 10 caracteres, 14 unidades UTF-16
  });
  it('correo y zona IANA', () => {
    expect(esCorreoValido(' a@b.co ')).toBe(true);
    expect(esCorreoValido('a@b')).toBe(false);
    expect(esZonaHorariaValida('America/Bogota')).toBe(true);
    expect(esZonaHorariaValida('Marte/Olimpo')).toBe(false);
    expect(esZonaHorariaValida('')).toBe(false);
    expect(esZonaHorariaValida('UTC')).toBe(true);
    // El backend compara la zona tal cual: no acepta otra escritura de la misma zona.
    expect(esZonaHorariaValida('america/bogota')).toBe(false);
  });
  it('texto opcional vacío se omite', () => {
    expect(aTextoOpcional('  ')).toBeUndefined();
    expect(aTextoOpcional(' x ')).toBe('x');
  });
});
