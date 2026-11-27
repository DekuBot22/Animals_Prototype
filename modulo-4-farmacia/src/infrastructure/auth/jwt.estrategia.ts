// Feature BASE
// Estrategia Passport-JWT: solo RS256, con la clave de `PLATAFORMA_JWKS_URL` (caché + `kid`) o
// `PLATAFORMA_PUBLIC_KEY_PEM`. Valida firma y `exp`; los claims se traducen a `UsuarioAutenticado`.
import { Inject, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import {
  usuarioDesdeClaims,
  type UsuarioAutenticado,
} from '../../domain/model/shared/claims-token';
import { ENTORNO, type Entorno } from '../config/entorno';
import { crearProveedorDeClave } from './proveedor-clave-jwt';

export const NOMBRE_ESTRATEGIA_JWT = 'jwt';

@Injectable()
export class JwtEstrategia extends PassportStrategy(Strategy, NOMBRE_ESTRATEGIA_JWT) {
  constructor(@Inject(ENTORNO) entorno: Entorno) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKeyProvider: crearProveedorDeClave(entorno),
      algorithms: ['RS256'],
      ignoreExpiration: false,
    });
  }

  validate(claims: unknown): UsuarioAutenticado {
    return usuarioDesdeClaims(claims);
  }
}
