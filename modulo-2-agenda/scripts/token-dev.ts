// Feature BASE
// Genera un token RS256 de desarrollo con los mismos claims que emite M0, para trabajar mientras
// M0 no existe. Guarda el par de claves en `.claves-dev/` (no se versiona) y muestra la línea
// `PLATAFORMA_PUBLIC_KEY_PEM` para el `.env`. Para que los cinco servicios acepten el mismo token,
// usa la misma carpeta de claves con `--claves <carpeta>`.
//
//   npm run token:dev -- --roles ADMIN_CLINICA,CAJERO --sedes <uuid>,<uuid> --nombre "Ana Pérez"
import { createSign, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface OpcionesTokenDev {
  usuarioId: string;
  clinicaId: string;
  nombre: string;
  roles: string[];
  sedes: string[];
  zonaHoraria: string;
  tarjetaProfesional?: string;
  /** Duración en segundos (por defecto 8 horas: es un token de desarrollo). */
  duracionSegundos: number;
  /** Instante de emisión en segundos (para pruebas). */
  ahora?: number;
}

export interface ParClaves {
  privadaPem: string;
  publicaPem: string;
}

const base64url = (datos: Buffer | string): string => Buffer.from(datos).toString('base64url');

export function cargarOCrearClaves(carpeta: string): ParClaves {
  const privada = join(carpeta, 'privada.pem');
  const publica = join(carpeta, 'publica.pem');
  if (existsSync(privada) && existsSync(publica)) {
    return { privadaPem: readFileSync(privada, 'utf8'), publicaPem: readFileSync(publica, 'utf8') };
  }
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const par = {
    privadaPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicaPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(privada, par.privadaPem, { mode: 0o600 });
  writeFileSync(publica, par.publicaPem);
  return par;
}

export function crearTokenDev(opciones: OpcionesTokenDev, claves: ParClaves): string {
  const ahora = opciones.ahora ?? Math.floor(Date.now() / 1000);
  const encabezado = { alg: 'RS256', typ: 'JWT', kid: 'dev' };
  const claims = {
    sub: opciones.usuarioId,
    clinicaId: opciones.clinicaId,
    nombre: opciones.nombre,
    roles: opciones.roles,
    sedes: opciones.sedes,
    zonaHoraria: opciones.zonaHoraria,
    ...(opciones.tarjetaProfesional ? { tarjetaProfesional: opciones.tarjetaProfesional } : {}),
    iat: ahora,
    exp: ahora + opciones.duracionSegundos,
  };
  const firmando = `${base64url(JSON.stringify(encabezado))}.${base64url(JSON.stringify(claims))}`;
  const firma = createSign('RSA-SHA256').update(firmando).sign(claves.privadaPem);
  return `${firmando}.${base64url(firma)}`;
}

export function lineaPemParaEnv(publicaPem: string): string {
  return `PLATAFORMA_PUBLIC_KEY_PEM="${publicaPem.trim().replace(/\r?\n/g, '\\n')}"`;
}

function leerArgumentos(argv: string[]): Record<string, string> {
  const valores: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const clave = argv[i];
    if (!clave.startsWith('--') || argv[i + 1] === undefined) {
      throw new Error(
        `Argumento inválido: ${clave}. Uso: --roles A,B --sedes id1,id2 [--clinica id] [--usuario id] [--nombre n] [--zona z] [--tp tarjeta] [--horas 8] [--claves carpeta]`,
      );
    }
    valores[clave.slice(2)] = argv[i + 1];
  }
  return valores;
}

function principal(): void {
  const a = leerArgumentos(process.argv.slice(2));
  const claves = cargarOCrearClaves(resolve(a.claves ?? '.claves-dev'));
  const token = crearTokenDev(
    {
      usuarioId: a.usuario ?? '00000000-0000-4000-8000-0000000000a1',
      clinicaId: a.clinica ?? '00000000-0000-4000-8000-0000000000c1',
      nombre: a.nombre ?? 'Usuario de desarrollo',
      roles: (a.roles ?? 'ADMIN_CLINICA').split(',').map((r) => r.trim()),
      sedes: (a.sedes ?? '00000000-0000-4000-8000-0000000000e1')
        .split(',')
        .filter(Boolean)
        .map((s) => s.trim()),
      zonaHoraria: a.zona ?? 'America/Bogota',
      ...(a.tp ? { tarjetaProfesional: a.tp } : {}),
      duracionSegundos: Math.round(Number(a.horas ?? '8') * 3600),
    },
    claves,
  );
  console.log('# Agrega esta línea al .env del servicio (misma clave en los cinco servicios):');
  console.log(lineaPemParaEnv(claves.publicaPem));
  console.log('\n# Token (Authorization: Bearer <token>):');
  console.log(token);
  console.log(
    `\n# Ejemplo: curl -H "Authorization: Bearer ${token.slice(0, 20)}..." -H "X-Sede-Id: <sedeId>" http://localhost:3000/health`,
  );
}

if (require.main === module) {
  try {
    principal();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
