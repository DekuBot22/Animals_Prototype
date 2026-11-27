// Feature M0-001
import type { ClaimsSesion, Jwks } from '../../../model/identidad/respuesta-sesion';

export interface TokenEmitido {
  token: string;
  expiraEn: Date;
}

export interface EmisorTokenPort {
  /** Firma el JWT RS256 de 60 minutos con la clave vigente (`kid` en la cabecera). */
  emitir(claims: ClaimsSesion, ahora: Date): Promise<TokenEmitido>;
  /** Claves públicas para validar sesiones: la vigente y, si hay, la anterior. */
  claves(): Promise<Jwks>;
}

export const MINUTOS_DE_VIDA_TOKEN = 60;

export const EMISOR_TOKEN_PORT = Symbol('EMISOR_TOKEN_PORT');
