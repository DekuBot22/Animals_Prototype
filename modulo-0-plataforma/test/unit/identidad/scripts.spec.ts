// Feature M0-001
// Scripts de M0-001: generar-claves (T004) y la semilla del superadministrador (T006).
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compare } from 'bcrypt';
import { createPrivateKey } from 'node:crypto';
import { lineasEnv } from '../../../scripts/generar-claves';
import { sembrarSuperadmin } from '../../../scripts/sembrar-superadmin';
import { cargarOCrearClaves } from '../../../scripts/token-dev';
import { parsearEntornoIdentidad } from '../../../src/infrastructure/config/entorno-identidad';

describe('scripts/generar-claves', () => {
  let carpeta: string;
  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'claves-m0-'));
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  it('las líneas del .env se pueden leer tal cual con el entorno de identidad', () => {
    const par = cargarOCrearClaves(carpeta);
    const lineas = lineasEnv(par, 'vet-dev-1').join('\n');
    const privada = /^JWT_PRIVATE_KEY_PEM="(.*)"$/m.exec(lineas)![1];
    expect(privada).not.toContain('\n');
    const entorno = parsearEntornoIdentidad({ JWT_PRIVATE_KEY_PEM: privada });
    expect(entorno.clavesPublicas[0].pem).toBe(par.publicaPem);
    expect(lineas).toContain('JWT_KID=vet-dev-1');
    expect(lineas).toMatch(/^PLATAFORMA_PUBLIC_KEY_PEM="-----BEGIN PUBLIC KEY-----\\n/m);
  });

  it('reutiliza el par existente', () => {
    const primero = cargarOCrearClaves(carpeta);
    expect(cargarOCrearClaves(carpeta)).toEqual(primero);
    expect(createPrivateKey(primero.privadaPem).asymmetricKeyType).toBe('rsa');
    expect(readFileSync(join(carpeta, 'publica.pem'), 'utf8')).toBe(primero.publicaPem);
  });

  (process.platform === 'win32' ? it.skip : it)(
    'la clave privada queda solo para el dueño (no aplica en Windows)',
    () => {
      cargarOCrearClaves(carpeta);
      expect(statSync(join(carpeta, 'privada.pem')).mode & 0o077).toBe(0);
    },
  );
});

describe('scripts/sembrar-superadmin', () => {
  const entorno = {
    SEED_SUPERADMIN_EMAIL: '  Super@Ejemplo.TEST ',
    SEED_SUPERADMIN_PASSWORD: 'CambiarEstaClave123',
  };

  function prismaFalso(existente = false) {
    const usuarios: Array<Record<string, unknown>> = [];
    return {
      usuarios,
      cliente: {
        usuario: {
          findUnique: jest.fn(async () => (existente ? { id: 'ya-existe' } : null)),
          create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
            usuarios.push(data);
            return data;
          }),
        },
      } as unknown as Parameters<typeof sembrarSuperadmin>[0],
    };
  }

  it('crea un SUPERADMIN sin clínica, con la contraseña como hash y cambio obligatorio', async () => {
    const { cliente, usuarios } = prismaFalso();
    await expect(sembrarSuperadmin(cliente, entorno)).resolves.toBe('CREADO');
    expect(usuarios[0]).toMatchObject({
      clinicaId: null,
      email: 'super@ejemplo.test',
      roles: ['SUPERADMIN'],
      activo: true,
      debeCambiarContrasena: true,
    });
    expect(usuarios[0].contrasenaHash).not.toBe('CambiarEstaClave123');
    expect(await compare('CambiarEstaClave123', usuarios[0].contrasenaHash as string)).toBe(true);
  });

  it('es idempotente: si el correo ya existe no toca nada', async () => {
    const { cliente, usuarios } = prismaFalso(true);
    await expect(sembrarSuperadmin(cliente, entorno)).resolves.toBe('YA_EXISTIA');
    expect(usuarios).toEqual([]);
  });

  it('exige un correo válido y una contraseña que cumpla la política', async () => {
    const { cliente } = prismaFalso();
    await expect(sembrarSuperadmin(cliente, {})).rejects.toThrow(/SEED_SUPERADMIN_EMAIL/);
    await expect(
      sembrarSuperadmin(cliente, { ...entorno, SEED_SUPERADMIN_PASSWORD: 'corta' }),
    ).rejects.toThrow(/SEED_SUPERADMIN_PASSWORD/);
  });
});
