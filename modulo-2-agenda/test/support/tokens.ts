// Feature BASE
// Pares RSA y tokens firmados para las pruebas (el par se genera en la prueba, no se versiona).
import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';

export interface ParRsa {
  privada: string;
  publicaPem: string;
  publicaObjeto: KeyObject;
  kid: string;
}

export function generarParRsa(kid = 'clave-1'): ParRsa {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    privada: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicaPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    publicaObjeto: publicKey,
    kid,
  };
}

export function jwkDe(par: ParRsa): Record<string, unknown> {
  return { ...par.publicaObjeto.export({ format: 'jwk' }), kid: par.kid, use: 'sig', alg: 'RS256' };
}

export const CLINICA_A = '11111111-1111-4111-8111-111111111111';
export const SEDE_1 = '22222222-2222-4222-8222-222222222222';
export const SEDE_2 = '33333333-3333-4333-8333-333333333333';
export const USUARIO_1 = '44444444-4444-4444-8444-444444444444';

export function claimsBase(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sub: USUARIO_1,
    clinicaId: CLINICA_A,
    nombre: 'Ana Pérez',
    roles: ['RECEPCIONISTA'],
    sedes: [SEDE_1],
    zonaHoraria: 'America/Bogota',
    ...extra,
  };
}

export interface OpcionesFirma {
  /** `null` firma sin `kid`. */
  kid?: string | null;
  algoritmo?: 'RS256' | 'HS256';
  expiraEn?: string | number;
  secretoHmac?: string;
}

export function firmarToken(
  par: ParRsa,
  claims: Record<string, unknown> = claimsBase(),
  opciones: OpcionesFirma = {},
): string {
  const jwt = new JwtService();
  if (opciones.algoritmo === 'HS256') {
    return jwt.sign(claims, {
      secret: opciones.secretoHmac ?? par.publicaPem,
      algorithm: 'HS256',
      expiresIn: '1h',
    });
  }
  const kid = opciones.kid === undefined ? par.kid : opciones.kid;
  return jwt.sign(claims, {
    privateKey: par.privada,
    algorithm: 'RS256',
    ...(kid === null ? {} : { keyid: kid }),
    expiresIn: opciones.expiraEn ?? '1h',
  });
}
