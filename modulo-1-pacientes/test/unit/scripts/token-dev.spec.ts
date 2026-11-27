// Feature BASE
import { JwtService } from '@nestjs/jwt';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { usuarioDesdeClaims } from '../../../src/domain/model/shared/claims-token';
import { cargarOCrearClaves, crearTokenDev, lineaPemParaEnv } from '../../../scripts/token-dev';
import { normalizarPem } from '../../../src/infrastructure/config/entorno';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

describe('scripts/token-dev.ts', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'claves-'));
  afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

  const opciones = {
    usuarioId: USUARIO_1,
    clinicaId: CLINICA_A,
    nombre: 'Dra. Vet',
    roles: ['VETERINARIO'],
    sedes: [SEDE_1],
    zonaHoraria: 'America/Bogota',
    tarjetaProfesional: 'TP-1234',
    duracionSegundos: 3600,
  };

  it('firma un token RS256 que se verifica con la clave pública y trae los claims de M0', () => {
    const claves = cargarOCrearClaves(carpeta);
    const token = crearTokenDev(opciones, claves);
    const claims = new JwtService().verify(token, {
      publicKey: claves.publicaPem,
      algorithms: ['RS256'],
    });
    expect(claims).toMatchObject({
      sub: USUARIO_1,
      clinicaId: CLINICA_A,
      nombre: 'Dra. Vet',
      roles: ['VETERINARIO'],
      sedes: [SEDE_1],
      zonaHoraria: 'America/Bogota',
      tarjetaProfesional: 'TP-1234',
    });
    expect(claims.exp - claims.iat).toBe(3600);
    expect(usuarioDesdeClaims(claims).usuarioId).toBe(USUARIO_1);
  });

  it('reutiliza el par de claves guardado (el mismo .env sirve para todos los tokens)', () => {
    const a = cargarOCrearClaves(carpeta);
    const b = cargarOCrearClaves(carpeta);
    expect(b).toEqual(a);
    if (process.platform !== 'win32')
      expect(statSync(join(carpeta, 'privada.pem')).mode & 0o077).toBe(0);
  });

  it('un token ya vencido no se acepta', () => {
    const claves = cargarOCrearClaves(carpeta);
    const token = crearTokenDev(
      { ...opciones, ahora: Math.floor(Date.now() / 1000) - 7200 },
      claves,
    );
    expect(() => new JwtService().verify(token, { publicKey: claves.publicaPem })).toThrow(
      'jwt expired',
    );
  });

  it('la línea para el .env se lee de vuelta con normalizarPem', () => {
    const { publicaPem } = cargarOCrearClaves(carpeta);
    const linea = lineaPemParaEnv(publicaPem);
    expect(linea.startsWith('PLATAFORMA_PUBLIC_KEY_PEM="-----BEGIN PUBLIC KEY-----\\n')).toBe(true);
    expect(linea).not.toContain('\n');
    expect(normalizarPem(linea.slice('PLATAFORMA_PUBLIC_KEY_PEM="'.length, -1))).toBe(
      publicaPem.trim(),
    );
  });
});
