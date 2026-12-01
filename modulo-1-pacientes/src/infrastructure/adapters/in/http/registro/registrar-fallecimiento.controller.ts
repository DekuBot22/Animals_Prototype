// Feature M1-005
// «Ficha de la mascota · Registrar fallecimiento»: recepción y veterinaria. No depende de la sede
// activa. La clínica y el responsable salen del token, nunca de la ruta ni del cuerpo. El
// controller solo traduce HTTP.
import { Body, Controller, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { MascotaNoEncontradaError } from '../../../../../domain/errors/mascota-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  REGISTRAR_FALLECIMIENTO_USE_CASE,
  type RegistrarFallecimientoUseCase,
} from '../../../../../domain/ports/in/registro/registrar-fallecimiento.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import { FallecimientoRegistradoDto, RegistrarFallecimientoDto } from './fallecimiento.dto';

@ApiTags('Mascotas')
@ApiBearerAuth()
@Controller('api')
export class RegistrarFallecimientoController {
  constructor(
    @Inject(REGISTRAR_FALLECIMIENTO_USE_CASE)
    private readonly casoDeUso: RegistrarFallecimientoUseCase,
  ) {}

  @Post('mascotas/:mascotaId/fallecimiento')
  @HttpCode(200)
  @Roles('RECEPCIONISTA', 'VETERINARIO')
  @ApiOperation({
    summary: 'Registra el fallecimiento de una mascota',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO (no usa la sede activa). La mascota pasa a FALLECIDA de forma irreversible, con su fecha (entre el nacimiento y hoy), causa opcional y quién y cuándo lo registró, y se publica MASCOTA_INACTIVADA (pacientes.mascota.inactivada) por el outbox, todo en la misma transacción. M2 cancela sus citas y recordatorios (M2-011). La historia clínica se conserva.',
  })
  @ApiResponse({ status: 200, type: FallecimientoRegistradoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o FECHA_FALLECIMIENTO_INVALIDA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'MASCOTA_FALLECIDA o VERSION_EN_CONFLICTO' })
  registrar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param(
      'mascotaId',
      new ParseUUIDPipe({ exceptionFactory: () => new MascotaNoEncontradaError() }),
    )
    mascotaId: string,
    @Body() cuerpo: RegistrarFallecimientoDto,
  ) {
    return this.casoDeUso.registrarFallecimiento(actor, mascotaId, cuerpo);
  }
}
