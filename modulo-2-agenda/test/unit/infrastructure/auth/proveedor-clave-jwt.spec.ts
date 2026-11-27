// Feature BASE
import {
  crearProveedorDeClave,
  kidDelToken,
  type ClienteJwks,
} from '../../../../src/infrastructure/auth/proveedor-clave-jwt';
import { claimsBase, firmarToken, generarParRsa } from '../../../support/tokens';

const resolver = (proveedor: ReturnType<typeof crearProveedorDeClave>, token: string) =>
  new Promise<{ error: Error | null; clave?: string }>((r) =>
    proveedor({} as never, token, (error, clave) => r({ error, clave })),
  );

describe('proveedor de la clave pública del JWT', () => {
  const par = generarParRsa('k1');

  it('con PLATAFORMA_PUBLIC_KEY_PEM usa esa clave fija', async () => {
    const proveedor = crearProveedorDeClave({ plataformaPublicKeyPem: par.publicaPem });
    expect(await resolver(proveedor, firmarToken(par))).toEqual({
      error: null,
      clave: par.publicaPem,
    });
  });

  it('el PEM tiene prioridad sobre el JWKS', async () => {
    const cliente: ClienteJwks = { getSigningKey: jest.fn() };
    const proveedor = crearProveedorDeClave(
      { plataformaPublicKeyPem: par.publicaPem, plataformaJwksUrl: 'http://x/jwks.json' },
      cliente,
    );
    await resolver(proveedor, firmarToken(par));
    expect(cliente.getSigningKey).not.toHaveBeenCalled();
  });

  it('con JWKS busca la clave por el kid del encabezado del token', async () => {
    const getSigningKey = jest.fn(async () => ({ getPublicKey: () => par.publicaPem }));
    const proveedor = crearProveedorDeClave(
      { plataformaJwksUrl: 'http://x/jwks.json' },
      { getSigningKey },
    );
    const resultado = await resolver(proveedor, firmarToken(par, claimsBase(), { kid: 'k1' }));
    expect(getSigningKey).toHaveBeenCalledWith('k1');
    expect(resultado).toEqual({ error: null, clave: par.publicaPem });
  });

  it('un kid desconocido o un JWKS caído devuelve error (el guard lo vuelve 401)', async () => {
    const getSigningKey = jest.fn(async () => {
      throw new Error('Unable to find a signing key that matches');
    });
    const proveedor = crearProveedorDeClave(
      { plataformaJwksUrl: 'http://x/jwks.json' },
      { getSigningKey },
    );
    const resultado = await resolver(proveedor, firmarToken(par));
    expect(resultado.error?.message).toContain('signing key');
    expect(resultado.clave).toBeUndefined();
  });

  it('sin ninguna de las dos variables falla al construirse', () => {
    expect(() => crearProveedorDeClave({})).toThrow('PLATAFORMA_JWKS_URL');
  });

  it('kidDelToken lee el kid y tolera basura', () => {
    expect(kidDelToken(firmarToken(par, claimsBase(), { kid: 'abc' }))).toBe('abc');
    expect(kidDelToken('no.es.token')).toBeUndefined();
    expect(kidDelToken('')).toBeUndefined();
  });
});
