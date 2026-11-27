// Feature BASE
// Feature M0-001
// Estrategia Passport-JWT: solo RS256, con la clave de `PLATAFORMA_JWKS_URL` (caché + `kid`) o
// `PLATAFORMA_PUBLIC_KEY_PEM`. Valida firma y `exp`; los claims se traducen a `UsuarioAutenticado`.
import { Inject, Injectable, Optional } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import {
  usuarioDesdeClaims,
  type UsuarioAutenticado,
} from '../../domain/model/shared/claims-token';
import { ENTORNO, type Entorno } from '../config/entorno';
import { crearProveedorDeClave, type ClavePublicaLocal } from './proveedor-clave-jwt';

export const NOMBRE_ESTRATEGIA_JWT = 'jwt';

/** Solo M0: sus propias claves públicas (vigente y anterior), para no consultarse a sí mismo. */
export const CLAVES_PUBLICAS_LOCALES = Symbol('CLAVES_PUBLICAS_LOCALES');

@Injectable()
export class JwtEstrategia extends PassportStrategy(Strategy, NOMBRE_ESTRATEGIA_JWT) {
  constructor(
    @Inject(ENTORNO) entorno: Entorno,
    @Optional() @Inject(CLAVES_PUBLICAS_LOCALES) clavesLocales?: ClavePublicaLocal[],
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKeyProvider: crearProveedorDeClave(entorno, undefined, clavesLocales),
      algorithms: ['RS256'],
      ignoreExpiration: false,
    });
  }

  validate(claims: unknown): UsuarioAutenticado {
    return usuarioDesdeClaims(claims);
  }
}
