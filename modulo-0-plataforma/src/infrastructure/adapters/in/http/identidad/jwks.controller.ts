// Feature M0-001
// `GET /.well-known/jwks.json` (US2, FR-004): las claves públicas con las que los demás módulos
// validan la sesión sin llamar a M0.
import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  OBTENER_JWKS_USE_CASE,
  type ObtenerJwksUseCase,
} from '../../../../../domain/ports/in/identidad/obtener-jwks.use-case';
import { Publico } from '../../../../auth/decoradores';
import { JwksDto } from './identidad.dto';

@ApiTags('Identidad')
@Controller('.well-known')
export class JwksController {
  constructor(@Inject(OBTENER_JWKS_USE_CASE) private readonly obtenerJwks: ObtenerJwksUseCase) {}

  @Publico()
  @Get('jwks.json')
  @ApiOperation({ summary: 'Claves públicas (vigente y anterior) para validar tokens' })
  @ApiResponse({ status: 200, type: JwksDto })
  claves(): Promise<JwksDto> {
    return this.obtenerJwks.ejecutar() as Promise<JwksDto>;
  }
}
