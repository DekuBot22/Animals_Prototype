// Feature BASE
// Feature M2-009
// Feature M2-017
// Variables de entorno: se validan al arrancar (el servicio no sube con una configuración rota).
import { MODULO, PACIENTES_FRONT_URL_LOCAL, SMTP_URL_LOCAL } from './modulo.config';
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

export interface ConfiguracionRecordatorios {
  smtpUrl: URL;
  remitente: string;
  activos: boolean;
}

export function configurarRecordatorios(env: Variables = process.env): ConfiguracionRecordatorios {
  const remitente = texto(env, 'SMTP_REMITENTE') || 'agenda@example.test';
  const activos = texto(env, 'RECORDATORIOS_ACTIVOS') || 'true';
  if (activos !== 'true' && activos !== 'false') {
    throw new EntornoInvalidoError(['RECORDATORIOS_ACTIVOS debe ser true o false']);
  }
  try {
    const smtpUrl = new URL(texto(env, 'SMTP_URL') || SMTP_URL_LOCAL);
    const puerto = Number(smtpUrl.port || (smtpUrl.protocol === 'smtps:' ? '465' : '25'));
    if (
      !['smtp:', 'smtps:'].includes(smtpUrl.protocol) ||
      !smtpUrl.hostname ||
      !Number.isInteger(puerto) ||
      puerto < 1 ||
      puerto > 65535
    )
      throw new Error();
    // Validar escapes sin incluir credenciales en el error de entorno.
    decodeURIComponent(smtpUrl.username);
    decodeURIComponent(smtpUrl.password);
    return { smtpUrl, remitente, activos: activos === 'true' };
  } catch {
    throw new EntornoInvalidoError(['SMTP_URL debe ser una URL smtp:// o smtps:// válida']);
  }
}

function esUrlHttp(valor: string): boolean {
  try {
    const url = new URL(valor);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function configurarPacientesFrontUrl(env: Variables = process.env): string {
  const baseUrl = texto(env, 'PACIENTES_FRONT_URL') || PACIENTES_FRONT_URL_LOCAL;
  if (!esUrlHttp(baseUrl) || /[?#]/.test(baseUrl)) {
    throw new EntornoInvalidoError([
      'PACIENTES_FRONT_URL debe ser una URL http(s) sin consulta ni fragmento',
    ]);
  }
  return baseUrl;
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
