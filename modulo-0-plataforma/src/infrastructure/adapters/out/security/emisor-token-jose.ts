// Feature M0-001
// Firma el JWT RS256 con `jose` (kid en la cabecera) y publica las claves públicas como JWKS.
import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { exportJWK, SignJWT } from 'jose';
import type { ClaimsSesion, Jwks } from '../../../../domain/model/identidad/respuesta-sesion';
import {
  MINUTOS_DE_VIDA_TOKEN,
  type EmisorTokenPort,
  type TokenEmitido,
} from '../../../../domain/ports/out/identidad/emisor-token.port';

export interface ConfiguracionEmisor {
  clavePrivadaPem: string;
  kid: string;
  clavesPublicas: Array<{ kid: string; pem: string }>;
}

export class EmisorTokenJose implements EmisorTokenPort {
  private readonly privada: KeyObject;

  constructor(private readonly configuracion: ConfiguracionEmisor) {
    this.privada = createPrivateKey(configuracion.clavePrivadaPem);
  }

  async emitir(claims: ClaimsSesion, ahora: Date): Promise<TokenEmitido> {
    const emitidoEn = Math.floor(ahora.getTime() / 1000);
    const expira = emitidoEn + MINUTOS_DE_VIDA_TOKEN * 60;
    const { sub, clinicaId, ...resto } = claims;
    const token = await new SignJWT({ ...(clinicaId ? { clinicaId } : {}), ...resto })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: this.configuracion.kid })
      .setSubject(sub)
      .setIssuedAt(emitidoEn)
      .setExpirationTime(expira)
      .sign(this.privada);
    return { token, expiraEn: new Date(expira * 1000) };
  }

  async claves(): Promise<Jwks> {
    const keys = await Promise.all(
      this.configuracion.clavesPublicas.map(async ({ kid, pem }) => {
        const jwk = await exportJWK(createPublicKey(pem));
        return {
          kty: jwk.kty as string,
          kid,
          use: 'sig' as const,
          alg: 'RS256' as const,
          n: jwk.n as string,
          e: jwk.e as string,
        };
      }),
    );
    return { keys };
  }
}
