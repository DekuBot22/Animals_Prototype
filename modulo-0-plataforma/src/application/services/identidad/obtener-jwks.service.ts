// Feature M0-001
// GET /.well-known/jwks.json (FR-004): la clave pública vigente y la anterior.
import type { Jwks } from '../../../domain/model/identidad/respuesta-sesion';
import type { ObtenerJwksUseCase } from '../../../domain/ports/in/identidad/obtener-jwks.use-case';
import type { EmisorTokenPort } from '../../../domain/ports/out/identidad/emisor-token.port';

export class ObtenerJwksService implements ObtenerJwksUseCase {
  constructor(private readonly emisor: EmisorTokenPort) {}

  ejecutar(): Promise<Jwks> {
    return this.emisor.claves();
  }
}
