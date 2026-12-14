// Feature M0-001
import { describe, expect, it, vi } from 'vitest';
import { error, instalarFetch } from '../test/helpers';
import {
  canjearCodigo,
  codigoDeBusqueda,
  continuarEnApp,
  intentoReciente,
  limpiarIntento,
  navegador,
  urlAutorizar,
  volverAValido,
} from './sso';

describe('sso', () => {
  it('volverA solo acepta URL http(s) absolutas', () => {
    expect(volverAValido('http://localhost:5171/inicio')).toBe('http://localhost:5171/inicio');
    expect(volverAValido('javascript:alert(1)')).toBeNull();
    expect(volverAValido('/relativa')).toBeNull();
    expect(volverAValido(null)).toBeNull();
  });

  it('arma la URL de autorización y lee el código del retorno', () => {
    expect(urlAutorizar('http://localhost:5171/x?a=1')).toBe(
      '/auth/autorizar?volverA=http%3A%2F%2Flocalhost%3A5171%2Fx%3Fa%3D1',
    );
    expect(urlAutorizar('http://app', 'http://m0')).toBe(
      'http://m0/auth/autorizar?volverA=http%3A%2F%2Fapp',
    );
    expect(codigoDeBusqueda('?codigo=abc')).toBe('abc');
    expect(codigoDeBusqueda('?x=1')).toBeNull();
  });

  it('canjea el código con POST /auth/token sin sesión', async () => {
    const llamadas = instalarFetch({
      'POST /auth/token': { status: 200, body: { tokenAcceso: 't' } },
    });
    expect((await canjearCodigo('abc')).tokenAcceso).toBe('t');
    expect(llamadas[0].body).toEqual({ codigo: 'abc' });
    instalarFetch({
      'POST /auth/token': error(
        400,
        'CODIGO_AUTORIZACION_INVALIDO',
        'El código no existe, venció o ya se usó.',
      ),
    });
    await expect(canjearCodigo('abc')).rejects.toMatchObject({
      codigoError: 'CODIGO_AUTORIZACION_INVALIDO',
    });
  });

  it('continuarEnApp navega y recuerda el intento para evitar bucles', () => {
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    continuarEnApp('http://app/x', 1000);
    expect(ir).toHaveBeenCalledWith(urlAutorizar('http://app/x'));
    expect(intentoReciente('http://app/x', 5000)).toBe(true);
    expect(intentoReciente('http://app/x', 20_000)).toBe(false);
    expect(intentoReciente('http://otra', 5000)).toBe(false);
    limpiarIntento();
    expect(intentoReciente('http://app/x', 5000)).toBe(false);
  });
});
