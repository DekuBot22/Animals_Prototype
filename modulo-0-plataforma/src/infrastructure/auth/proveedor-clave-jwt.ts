// Feature BASE
// Feature M0-001
// Dónde se obtiene la clave pública que valida el JWT RS256:
//   - `PLATAFORMA_PUBLIC_KEY_PEM` (local): una sola clave fija.
//   - `PLATAFORMA_JWKS_URL`: JWKS de M0 con caché y búsqueda por `kid` (jwks-rsa).
//   - Claves locales por `kid` (solo M0, que es dueño de las claves): la vigente y la anterior.
import jwksRsa from 'jwks-rsa';
import type { Request } from 'express';
import type { Entorno } from '../config/entorno';

export type ObtenerClave = (
  req: Request,
  tokenCrudo: string,
  hecho: (error: Error | null, clave?: string) => void,
) => void;

/** Lo mínimo que necesitamos de `JwksClient` (permite sustituirlo en pruebas). */
export interface ClienteJwks {
  getSigningKey(kid?: string): Promise<{ getPublicKey(): string }>;
}

/** Lee el `kid` del encabezado del JWT sin verificarlo (la verificación la hace passport-jwt). */
export function kidDelToken(tokenCrudo: string): string | undefined {
  try {
    const encabezado = JSON.parse(
      Buffer.from(tokenCrudo.split('.')[0] ?? '', 'base64url').toString('utf8'),
    );
    return typeof encabezado?.kid === 'string' ? encabezado.kid : undefined;
  } catch {
    return undefined;
  }
}

export function crearClienteJwks(jwksUrl: string): ClienteJwks {
  return jwksRsa({
    jwksUri: jwksUrl,
    cache: true,
    cacheMaxEntries: 10,
    cacheMaxAge: 10 * 60 * 1000,
    rateLimit: true,
    jwksRequestsPerMinute: 10,
    timeout: 3000,
  });
}

/** Clave pública que M0 conoce directamente (no necesita descargarla de su propio JWKS). */
export interface ClavePublicaLocal {
  kid: string;
  pem: string;
}

export function crearProveedorDeClave(
  entorno: Pick<Entorno, 'plataformaJwksUrl' | 'plataformaPublicKeyPem'>,
  clienteJwks?: ClienteJwks,
  clavesLocales: readonly ClavePublicaLocal[] = [],
): ObtenerClave {
  if (clavesLocales.length > 0) {
    return (_req, tokenCrudo, hecho) => {
      const kid = kidDelToken(tokenCrudo);
      const clave = clavesLocales.find((c) => c.kid === kid);
      if (clave) hecho(null, clave.pem);
      else hecho(new Error('Ninguna clave local coincide con el kid del token'));
    };
  }
  const pem = entorno.plataformaPublicKeyPem;
  if (pem) return (_req, _token, hecho) => hecho(null, pem);

  const jwksUrl = entorno.plataformaJwksUrl;
  if (!jwksUrl) throw new Error('Falta PLATAFORMA_JWKS_URL o PLATAFORMA_PUBLIC_KEY_PEM');
  const cliente = clienteJwks ?? crearClienteJwks(jwksUrl);

  return (_req, tokenCrudo, hecho) => {
    const kid = kidDelToken(tokenCrudo);
    cliente
      .getSigningKey(kid)
      .then((clave) => hecho(null, clave.getPublicKey()))
      // Un `kid` desconocido o un JWKS inalcanzable se ve igual para el cliente: 401.
      .catch((error: unknown) => hecho(error instanceof Error ? error : new Error(String(error))));
  };
}
