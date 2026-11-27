// Feature M0-001
// Adaptadores de identidad que no tocan la base de datos: bcrypt, firma con jose, secretos, cookie,
// entorno, claves locales del guard y la excepción del verificador de aislamiento.
import { createPublicKey } from 'node:crypto';
import { compare } from 'bcrypt';
import { decodeProtectedHeader, importJWK, jwtVerify } from 'jose';
import type { Request, Response } from 'express';
import type { ClaimsSesion } from '../../../src/domain/model/identidad/respuesta-sesion';
import { HasheadorBcrypt } from '../../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { EmisorTokenJose } from '../../../src/infrastructure/adapters/out/security/emisor-token-jose';
import { GeneradorSecretosCrypto } from '../../../src/infrastructure/adapters/out/security/generador-secretos-crypto';
import {
  borrarCookieSesion,
  fijarCookieSesion,
  leerCookie,
} from '../../../src/infrastructure/adapters/in/http/identidad/cookie-sesion-navegador';
import {
  crearVerificadorFiltroClinica,
  FiltroClinicaOmitidoError,
} from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION } from '../../../src/infrastructure/adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion';
import { usuarioDeFila } from '../../../src/infrastructure/adapters/out/persistence/identidad/prisma-usuario-identidad.repository';
import {
  crearProveedorDeClave,
  type ObtenerClave,
} from '../../../src/infrastructure/auth/proveedor-clave-jwt';
import {
  EntornoIdentidadInvalidoError,
  parsearEntornoIdentidad,
} from '../../../src/infrastructure/config/entorno-identidad';
import { claimsBase, firmarToken, generarParRsa } from '../../support/tokens';

const par = generarParRsa('vet-1');
const AHORA = new Date('2026-12-01T20:00:00Z');
const claims: ClaimsSesion = {
  sub: 'u-1',
  clinicaId: 'c-1',
  nombre: 'Ana',
  roles: ['VETERINARIO'],
  sedes: ['s-1'],
  zonaHoraria: 'America/Bogota',
  tarjetaProfesional: 'TP-1',
};

describe('HasheadorBcrypt (NFR-001, FR-008)', () => {
  it('usa bcrypt con costo 10 y nunca guarda la contraseña en claro', async () => {
    const hash = await new HasheadorBcrypt().hashear('Contrasena123');
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(hash).not.toContain('Contrasena123');
    expect(await compare('Contrasena123', hash)).toBe(true);
  });

  it('compara en tiempo constante (bcrypt) y rechaza la contraseña equivocada', async () => {
    const h = new HasheadorBcrypt(4);
    const hash = await h.hashear('Contrasena123');
    expect(await h.comparar('Contrasena123', hash)).toBe(true);
    expect(await h.comparar('contrasena123', hash)).toBe(false);
  });

  it('compararConHashFalso gasta una comparación completa y no falla', async () => {
    await expect(
      new HasheadorBcrypt(4).compararConHashFalso('lo-que-sea'),
    ).resolves.toBeUndefined();
  });
});

describe('GeneradorSecretosCrypto', () => {
  const g = new GeneradorSecretosCrypto();

  it('los códigos son largos, distintos y seguros para una URL', () => {
    const a = g.nuevoCodigo();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(g.nuevoCodigo()).not.toBe(a);
  });

  it('hashear es SHA-256 en hexadecimal y determinista', () => {
    expect(g.hashear('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('nuevoId es un uuid v4', () => {
    expect(g.nuevoId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe('EmisorTokenJose (FR-001, FR-004)', () => {
  const emisor = new EmisorTokenJose({
    clavePrivadaPem: par.privada,
    kid: 'vet-1',
    clavesPublicas: [{ kid: 'vet-1', pem: par.publicaPem }],
  });

  it('firma RS256 con kid, vence a los 60 minutos y trae los claims del plan', async () => {
    const { token, expiraEn } = await emisor.emitir(claims, AHORA);
    expect(decodeProtectedHeader(token)).toMatchObject({ alg: 'RS256', kid: 'vet-1', typ: 'JWT' });
    const { payload } = await jwtVerify(token, par.publicaObjeto, {
      algorithms: ['RS256'],
      currentDate: AHORA,
    });
    expect(payload).toMatchObject({ ...claims, iat: AHORA.getTime() / 1000 });
    expect(payload.exp).toBe(AHORA.getTime() / 1000 + 3600);
    expect(expiraEn).toEqual(new Date(AHORA.getTime() + 3_600_000));
  });

  it('el token vence: validado 60 minutos después se rechaza', async () => {
    const { token } = await emisor.emitir(claims, AHORA);
    await expect(
      jwtVerify(token, par.publicaObjeto, {
        algorithms: ['RS256'],
        currentDate: new Date(AHORA.getTime() + 3_600_000),
      }),
    ).rejects.toThrow(/exp/);
  });

  it('sin clínica (superadmin) no escribe clinicaId', async () => {
    const { token } = await emisor.emitir({ ...claims, clinicaId: null, sedes: [] }, AHORA);
    const { payload } = await jwtVerify(token, par.publicaObjeto, { currentDate: AHORA });
    expect(payload).not.toHaveProperty('clinicaId');
  });

  it('el JWKS trae la parte pública de cada clave con su kid y valida los tokens', async () => {
    const anterior = generarParRsa('vet-0');
    const conAnterior = new EmisorTokenJose({
      clavePrivadaPem: par.privada,
      kid: 'vet-1',
      clavesPublicas: [
        { kid: 'vet-1', pem: par.publicaPem },
        { kid: 'vet-0', pem: anterior.publicaPem },
      ],
    });
    const { keys } = await conAnterior.claves();
    expect(keys.map((k) => k.kid)).toEqual(['vet-1', 'vet-0']);
    expect(keys[0]).toMatchObject({ kty: 'RSA', use: 'sig', alg: 'RS256' });
    const esperada = createPublicKey(par.publicaPem).export({ format: 'jwk' });
    expect(keys[0]).toMatchObject({ n: esperada.n, e: esperada.e });
    const { token } = await conAnterior.emitir(claims, AHORA);
    const clave = await importJWK({ ...keys[0] }, 'RS256');
    await expect(jwtVerify(token, clave, { currentDate: AHORA })).resolves.toBeDefined();
  });
});

describe('cookie vet_sso', () => {
  const peticion = (cookie?: string) => ({ headers: { cookie } }) as unknown as Request;

  it('lee la cookie entre otras y descarta lo ilegible', () => {
    expect(leerCookie(peticion('a=1; vet_sso=abc-123; b=2'), 'vet_sso')).toBe('abc-123');
    expect(leerCookie(peticion('a=1'), 'vet_sso')).toBeUndefined();
    expect(leerCookie(peticion(undefined), 'vet_sso')).toBeUndefined();
    expect(leerCookie(peticion('vet_sso=%E0%A4%A'), 'vet_sso')).toBeUndefined();
    expect(leerCookie(peticion('xvet_sso=otra; sin-igual'), 'vet_sso')).toBeUndefined();
  });

  it('se fija httpOnly, Secure y SameSite=Lax; borrarla usa las mismas opciones', () => {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() } as unknown as Response;
    const vence = new Date('2026-12-02T00:00:00Z');
    fijarCookieSesion(res, 'sesion-1', vence);
    expect(res.cookie).toHaveBeenCalledWith('vet_sso', 'sesion-1', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      expires: vence,
    });
    borrarCookieSesion(res);
    expect(res.clearCookie).toHaveBeenCalledWith('vet_sso', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });
});

describe('entorno de identidad (la app no arranca sin clave privada)', () => {
  const base = { JWT_PRIVATE_KEY_PEM: par.privada };

  it('sin JWT_PRIVATE_KEY_PEM falla con un mensaje claro', () => {
    expect(() => parsearEntornoIdentidad({})).toThrow(EntornoIdentidadInvalidoError);
    expect(() => parsearEntornoIdentidad({})).toThrow(/JWT_PRIVATE_KEY_PEM es obligatoria/);
  });

  it('rechaza una clave que no es una clave privada RSA', () => {
    expect(() => parsearEntornoIdentidad({ JWT_PRIVATE_KEY_PEM: 'texto' })).toThrow(
      /clave privada RSA/,
    );
    expect(() => parsearEntornoIdentidad({ JWT_PRIVATE_KEY_PEM: par.publicaPem })).toThrow(
      /clave privada RSA/,
    );
  });

  it('con solo la clave privada: kid por defecto, su clave pública y la URL de login del frontend', () => {
    const e = parsearEntornoIdentidad(base);
    expect(e.kid).toBe('vet-dev-1');
    expect(e.clavesPublicas).toEqual([{ kid: 'vet-dev-1', pem: par.publicaPem }]);
    expect(e.appsPermitidas).toEqual([]);
    expect(e.urlLogin).toBe('http://localhost:5170/login');
  });

  it('acepta la clave en una línea con \\n literales (como en un .env)', () => {
    const enUnaLinea = par.privada.trim().replace(/\n/g, '\\n');
    expect(
      parsearEntornoIdentidad({ JWT_PRIVATE_KEY_PEM: enUnaLinea }).clavesPublicas,
    ).toHaveLength(1);
  });

  it('la clave anterior exige su kid, distinto del vigente, y se agrega a las públicas', () => {
    const anterior = generarParRsa('vet-0');
    expect(() =>
      parsearEntornoIdentidad({ ...base, JWT_PREVIOUS_PUBLIC_KEY_PEM: anterior.publicaPem }),
    ).toThrow(/JWT_PREVIOUS_KID es obligatoria/);
    expect(() =>
      parsearEntornoIdentidad({
        ...base,
        JWT_KID: 'k',
        JWT_PREVIOUS_KID: 'k',
        JWT_PREVIOUS_PUBLIC_KEY_PEM: anterior.publicaPem,
      }),
    ).toThrow(/distinto de JWT_KID/);
    expect(() =>
      parsearEntornoIdentidad({
        ...base,
        JWT_PREVIOUS_KID: 'vet-0',
        JWT_PREVIOUS_PUBLIC_KEY_PEM: 'x',
      }),
    ).toThrow(/clave pública RSA/);
    const ok = parsearEntornoIdentidad({
      ...base,
      JWT_PREVIOUS_KID: 'vet-0',
      JWT_PREVIOUS_PUBLIC_KEY_PEM: anterior.publicaPem,
    });
    expect(ok.clavesPublicas.map((c) => c.kid)).toEqual(['vet-dev-1', 'vet-0']);
  });

  it('APPS_PERMITIDAS es una lista de URLs http(s) separadas por coma', () => {
    const e = parsearEntornoIdentidad({
      ...base,
      APPS_PERMITIDAS: ' http://localhost:5171 , https://m2.clinica.co ,',
    });
    expect(e.appsPermitidas).toEqual(['http://localhost:5171', 'https://m2.clinica.co']);
    expect(() =>
      parsearEntornoIdentidad({ ...base, APPS_PERMITIDAS: 'localhost:5171,ftp://x' }),
    ).toThrow(/APPS_PERMITIDAS/);
  });
});

describe('claves públicas locales del guard de M0 (T006)', () => {
  const resolver = (proveedor: ObtenerClave, token: string) =>
    new Promise<{ error: Error | null; clave?: string }>((r) =>
      proveedor({} as never, token, (error, clave) => r({ error, clave })),
    );
  const anterior = generarParRsa('vet-0');
  const proveedor = crearProveedorDeClave({}, undefined, [
    { kid: 'vet-1', pem: par.publicaPem },
    { kid: 'vet-0', pem: anterior.publicaPem },
  ]);

  it('elige la clave por el kid del token: la vigente y la anterior', async () => {
    expect((await resolver(proveedor, firmarToken(par))).clave).toBe(par.publicaPem);
    expect(
      (await resolver(proveedor, firmarToken(anterior, claimsBase(), { kid: 'vet-0' }))).clave,
    ).toBe(anterior.publicaPem);
  });

  it('un kid desconocido o ausente devuelve error (el guard lo vuelve 401)', async () => {
    expect(
      (await resolver(proveedor, firmarToken(par, claimsBase(), { kid: 'otro' }))).error,
    ).toBeInstanceOf(Error);
    expect(
      (await resolver(proveedor, firmarToken(par, claimsBase(), { kid: null }))).error,
    ).toBeInstanceOf(Error);
  });
});

describe('verificador de aislamiento y las búsquedas previas a la autenticación', () => {
  const siguiente = jest.fn(async () => 'ok');
  beforeEach(() => siguiente.mockClear());

  it('sin exenciones, una consulta sin clinicaId falla', async () => {
    const v = crearVerificadorFiltroClinica(['Usuario']);
    await expect(
      v({ model: 'Usuario', action: 'findUnique', args: { where: { id: 'u' } } }, siguiente),
    ).rejects.toBeInstanceOf(FiltroClinicaOmitidoError);
  });

  it('solo las consultas declaradas como previas a la autenticación pasan sin clinicaId', async () => {
    const v = crearVerificadorFiltroClinica(
      ['Usuario', 'SesionSso', 'CodigoAutorizacion'],
      BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION,
    );
    await expect(
      v({ model: 'Usuario', action: 'findUnique', args: { where: { id: 'u' } } }, siguiente),
    ).resolves.toBe('ok');
    await expect(
      v({ model: 'SesionSso', action: 'findUnique', args: { where: { id: 's' } } }, siguiente),
    ).resolves.toBe('ok');
    // Lo demás sigue exigiendo clinicaId, aunque sea del mismo modelo.
    await expect(
      v({ model: 'Usuario', action: 'findMany', args: { where: { activo: true } } }, siguiente),
    ).rejects.toBeInstanceOf(FiltroClinicaOmitidoError);
    await expect(
      v({ model: 'SesionSso', action: 'updateMany', args: { where: { id: 's' } } }, siguiente),
    ).rejects.toBeInstanceOf(FiltroClinicaOmitidoError);
    await expect(
      v(
        { model: 'Usuario', action: 'findFirst', args: { where: { id: 'u', clinicaId: null } } },
        siguiente,
      ),
    ).resolves.toBe('ok');
  });
});

describe('usuarioDeFila (de la fila de Prisma al dominio)', () => {
  const fila = (sedes: Array<{ id: string; activa: boolean }>) =>
    ({
      id: 'u-1',
      clinicaId: 'c-1',
      email: 'ana@patitas.co',
      nombre: 'Ana',
      contrasenaHash: 'h',
      roles: ['CAJERO'],
      tarjetaProfesional: null,
      activo: true,
      debeCambiarContrasena: false,
      intentosFallidos: 2,
      bloqueadoHasta: null,
      clinica: { id: 'c-1', estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
      sedes: sedes.map((s) => ({
        usuarioId: 'u-1',
        sedeId: s.id,
        sede: { id: s.id, activa: s.activa },
      })),
    }) as unknown as Parameters<typeof usuarioDeFila>[0];

  it('solo cuenta las sedes activas, ordenadas', () => {
    const u = usuarioDeFila(
      fila([
        { id: 's-2', activa: true },
        { id: 's-3', activa: false },
        { id: 's-1', activa: true },
      ]),
    );
    expect(u.sedes).toEqual(['s-1', 's-2']);
    expect(u).toMatchObject({
      clinicaId: 'c-1',
      intentosFallidos: 2,
      zonaHoraria: 'America/Bogota',
    });
  });

  it('un superadministrador (sin clínica) no tiene clínica', () => {
    const f = { ...fila([]), clinicaId: null, clinica: null, roles: ['SUPERADMIN'] };
    expect(usuarioDeFila(f as unknown as Parameters<typeof usuarioDeFila>[0])).toMatchObject({
      clinicaId: null,
      esSuperadmin: true,
    });
  });
});
