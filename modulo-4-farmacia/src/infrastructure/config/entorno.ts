// Feature BASE
// Feature M4-012
// Variables de entorno: se validan al arrancar (el servicio no sube con una configuración rota).
import { MODULO } from './modulo.config';
import type { ConfiguracionModulo } from './modulo.config.tipos';

export interface EntornoCliente {
  prefijoEnv: string;
  baseUrl: string;
  timeoutMs: number;
}

export interface Entorno {
  puerto: number;
  databaseUrl: string;
  /** Vacío = mensajería desactivada (pruebas y desarrollo sin broker). */
  rabbitmqUrl: string;
  corsOrigenes: string[];
  plataformaJwksUrl?: string;
  plataformaPublicKeyPem?: string;
  clientes: EntornoCliente[];
}

export const ENTORNO = Symbol('ENTORNO');

export class EntornoInvalidoError extends Error {
  constructor(readonly problemas: string[]) {
    super(`Configuración de entorno inválida:\n - ${problemas.join('\n - ')}`);
    this.name = 'EntornoInvalidoError';
  }
}

type Variables = Record<string, string | undefined>;

function texto(env: Variables, nombre: string): string {
  return (env[nombre] ?? '').trim();
}

export interface ConfiguracionSmtp {
  host: string;
  puerto: number;
  remitente: string;
  seguro: boolean;
  requiereTls: boolean;
  credenciales?: { usuario: string; clave: string };
}

export function configurarSmtpDeCompras(env: Variables = process.env): ConfiguracionSmtp {
  const problemas: string[] = [];
  const puerto = Number(texto(env, 'FARMACIA_SMTP_PORT') || '1025');
  const seguro = texto(env, 'FARMACIA_SMTP_SEGURO') || 'false';
  const requiereTls = texto(env, 'FARMACIA_SMTP_REQUIERE_TLS') || 'false';
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
    problemas.push('FARMACIA_SMTP_PORT debe ser un entero entre 1 y 65535');
  }
  if (seguro !== 'true' && seguro !== 'false') {
    problemas.push('FARMACIA_SMTP_SEGURO debe ser true o false');
  }
  if (requiereTls !== 'true' && requiereTls !== 'false') {
    problemas.push('FARMACIA_SMTP_REQUIERE_TLS debe ser true o false');
  }
  if (problemas.length) throw new EntornoInvalidoError(problemas);
  const usuario = texto(env, 'FARMACIA_SMTP_USUARIO');
  return {
    host: texto(env, 'FARMACIA_SMTP_HOST') || '127.0.0.1',
    puerto,
    remitente: texto(env, 'FARMACIA_SMTP_REMITENTE') || 'farmacia@example.test',
    seguro: seguro === 'true',
    requiereTls: requiereTls === 'true',
    ...(usuario ? { credenciales: { usuario, clave: env.FARMACIA_SMTP_CLAVE ?? '' } } : {}),
  };
}

function esUrlHttp(valor: string): boolean {
  try {
    const url = new URL(valor);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** La clave pública en una línea de `.env` suele traer `\n` literales. */
export function normalizarPem(pem: string): string {
  return pem.replace(/\\n/g, '\n').trim();
}

export const TIMEOUT_POR_DEFECTO_MS = 500;

export function parsearEntorno(env: Variables, modulo: ConfiguracionModulo = MODULO): Entorno {
  const problemas: string[] = [];

  let puerto = modulo.puerto;
  if (texto(env, 'PORT') !== '') {
    const valor = Number(texto(env, 'PORT'));
    if (!Number.isInteger(valor) || valor < 1 || valor > 65535) {
      problemas.push('PORT debe ser un entero entre 1 y 65535');
    } else puerto = valor;
  }

  const databaseUrl = texto(env, 'DATABASE_URL');
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    problemas.push('DATABASE_URL es obligatoria y debe empezar por postgresql://');
  }

  const rabbitmqUrl = texto(env, 'RABBITMQ_URL');
  if (rabbitmqUrl !== '' && !/^amqps?:\/\//.test(rabbitmqUrl)) {
    problemas.push(
      'RABBITMQ_URL debe empezar por amqp:// o amqps:// (vacía desactiva la mensajería)',
    );
  }

  const jwksUrl = texto(env, 'PLATAFORMA_JWKS_URL');
  const pem = texto(env, 'PLATAFORMA_PUBLIC_KEY_PEM');
  if (jwksUrl === '' && pem === '') {
    problemas.push('Define PLATAFORMA_JWKS_URL (o PLATAFORMA_PUBLIC_KEY_PEM en local)');
  }
  if (jwksUrl !== '' && !esUrlHttp(jwksUrl)) {
    problemas.push('PLATAFORMA_JWKS_URL debe ser una URL http(s)');
  }
  if (pem !== '' && !normalizarPem(pem).includes('BEGIN PUBLIC KEY')) {
    problemas.push('PLATAFORMA_PUBLIC_KEY_PEM debe ser una clave pública PEM (BEGIN PUBLIC KEY)');
  }

  const clientes: EntornoCliente[] = [];
  for (const cliente of modulo.clientesRest) {
    const nombreUrl = `${cliente.prefijoEnv}_BASE_URL`;
    const nombreTimeout = `${cliente.prefijoEnv}_TIMEOUT_MS`;
    const baseUrl = texto(env, nombreUrl);
    if (!esUrlHttp(baseUrl))
      problemas.push(`${nombreUrl} es obligatoria y debe ser una URL http(s)`);
    let timeoutMs = TIMEOUT_POR_DEFECTO_MS;
    if (texto(env, nombreTimeout) !== '') {
      const valor = Number(texto(env, nombreTimeout));
      if (!Number.isInteger(valor) || valor < 1 || valor > 60_000) {
        problemas.push(`${nombreTimeout} debe ser un entero de milisegundos entre 1 y 60000`);
      } else timeoutMs = valor;
    }
    clientes.push({
      prefijoEnv: cliente.prefijoEnv,
      baseUrl: baseUrl.replace(/\/+$/, ''),
      timeoutMs,
    });
  }

  if (problemas.length > 0) throw new EntornoInvalidoError(problemas);

  return {
    puerto,
    databaseUrl,
    rabbitmqUrl,
    corsOrigenes: texto(env, 'CORS_ORIGIN')
      .split(',')
      .map((o) => o.trim())
      .filter((o) => o !== ''),
    ...(jwksUrl !== '' ? { plataformaJwksUrl: jwksUrl } : {}),
    ...(pem !== '' ? { plataformaPublicKeyPem: normalizarPem(pem) } : {}),
    clientes,
  };
}
