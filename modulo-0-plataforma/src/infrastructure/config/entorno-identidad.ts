// Feature M0-001
// Variables de entorno de la emisión de sesiones (solo M0): claves RSA, apps permitidas y la
// pantalla de login. Se validan al arrancar: la app no sube sin clave privada válida.
import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { MODULO } from './modulo.config';
import { normalizarPem } from './entorno';

export interface ClavePublicaConfigurada {
  kid: string;
  pem: string;
}

export interface EntornoIdentidad {
  /** Clave privada PKCS#8 (PEM) con la que M0 firma los tokens. */
  clavePrivadaPem: string;
  kid: string;
  /** Clave vigente + la anterior (si hay): las dos se publican en el JWKS y las dos validan. */
  clavesPublicas: ClavePublicaConfigurada[];
  appsPermitidas: string[];
  /** Pantalla de login de M0 a la que `/auth/autorizar` manda al usuario sin sesión. */
  urlLogin: string;
}

export const ENTORNO_IDENTIDAD = Symbol('ENTORNO_IDENTIDAD');

export class EntornoIdentidadInvalidoError extends Error {
  constructor(readonly problemas: string[]) {
    super(`Configuración de identidad inválida:\n - ${problemas.join('\n - ')}`);
    this.name = 'EntornoIdentidadInvalidoError';
  }
}

type Variables = Record<string, string | undefined>;

const texto = (env: Variables, nombre: string): string => (env[nombre] ?? '').trim();

function esUrlHttp(valor: string): boolean {
  try {
    const url = new URL(valor);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function pemPublicoDe(clave: KeyObject): string {
  const publica = clave.type === 'private' ? createPublicKey(clave) : clave;
  return publica.export({ type: 'spki', format: 'pem' }).toString();
}

export function parsearEntornoIdentidad(env: Variables): EntornoIdentidad {
  const problemas: string[] = [];

  let clavePrivadaPem = normalizarPem(texto(env, 'JWT_PRIVATE_KEY_PEM'));
  let clavePublicaVigente = '';
  if (clavePrivadaPem === '') {
    problemas.push('JWT_PRIVATE_KEY_PEM es obligatoria (genérela con `npm run claves:dev`)');
  } else {
    try {
      const privada = createPrivateKey(clavePrivadaPem);
      if (privada.asymmetricKeyType !== 'rsa') throw new Error('no es RSA');
      clavePublicaVigente = pemPublicoDe(privada);
    } catch {
      clavePrivadaPem = '';
      problemas.push('JWT_PRIVATE_KEY_PEM debe ser una clave privada RSA en formato PEM (PKCS#8)');
    }
  }

  const kid = texto(env, 'JWT_KID') || 'vet-dev-1';
  const clavesPublicas: ClavePublicaConfigurada[] = [];
  if (clavePublicaVigente !== '') clavesPublicas.push({ kid, pem: clavePublicaVigente });

  const previaPem = normalizarPem(texto(env, 'JWT_PREVIOUS_PUBLIC_KEY_PEM'));
  if (previaPem !== '') {
    const previaKid = texto(env, 'JWT_PREVIOUS_KID');
    if (previaKid === '') {
      problemas.push(
        'JWT_PREVIOUS_KID es obligatoria cuando se define JWT_PREVIOUS_PUBLIC_KEY_PEM',
      );
    } else if (previaKid === kid) {
      problemas.push('JWT_PREVIOUS_KID debe ser distinto de JWT_KID');
    }
    try {
      const publica = createPublicKey(previaPem);
      if (publica.asymmetricKeyType !== 'rsa') throw new Error('no es RSA');
      if (previaKid !== '' && previaKid !== kid) {
        clavesPublicas.push({ kid: previaKid, pem: pemPublicoDe(publica) });
      }
    } catch {
      problemas.push('JWT_PREVIOUS_PUBLIC_KEY_PEM debe ser una clave pública RSA en formato PEM');
    }
  }

  const appsPermitidas = texto(env, 'APPS_PERMITIDAS')
    .split(',')
    .map((a) => a.trim())
    .filter((a) => a !== '');
  for (const app of appsPermitidas) {
    if (!esUrlHttp(app)) problemas.push(`APPS_PERMITIDAS: "${app}" no es una URL http(s)`);
  }

  const urlLogin = texto(env, 'URL_LOGIN') || `http://localhost:${MODULO.puertoFrontend}/login`;
  if (!esUrlHttp(urlLogin)) problemas.push('URL_LOGIN debe ser una URL http(s)');

  if (problemas.length > 0) throw new EntornoIdentidadInvalidoError(problemas);
  return { clavePrivadaPem, kid, clavesPublicas, appsPermitidas, urlLogin };
}
