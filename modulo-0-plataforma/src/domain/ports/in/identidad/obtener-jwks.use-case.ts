// Feature M0-001
import type { Jwks } from '../../../model/identidad/respuesta-sesion';

export interface ObtenerJwksUseCase {
  ejecutar(): Promise<Jwks>;
}

export const OBTENER_JWKS_USE_CASE = Symbol('OBTENER_JWKS_USE_CASE');
