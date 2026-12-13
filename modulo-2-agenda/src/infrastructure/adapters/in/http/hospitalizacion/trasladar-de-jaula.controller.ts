// Feature M2-014
import { Body, Controller, Inject, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Allow } from 'class-validator';
import {
  TRASLADAR_DE_JAULA,
  type TrasladarDeJaulaUseCase,
} from '../../../../../domain/ports/in/hospitalizacion/trasladar-de-jaula.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';

class SinParametrosDto {}

class TrasladarDeJaulaDto {
  @ApiProperty({ type: String, format: 'uuid', example: 'f797c5d7-555d-4d2f-989e-cbc34da58981' })
  @Allow()
  jaulaId!: unknown;

  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: 500,
    example: 'Traslado a cuidados intensivos',
  })
  @Allow()
  motivo!: unknown;

  @ApiPropertyOptional({ type: Boolean, example: false })
  @Allow()
  infeccioso?: unknown;

  @ApiProperty({ type: 'integer', minimum: 1, example: 1 })
  @Allow()
  version!: unknown;
}

@ApiTags('Hospitalización')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Sede-Id',
  required: true,
  description: 'UUID de la sede activa.',
  example: '9b0e7a68-f9ae-4783-9d03-0b7c19103ded',
})
@Controller('api/hospitalizaciones')
@Roles('VETERINARIO')
@RequiereSede()
export class TrasladarDeJaulaController {
  constructor(@Inject(TRASLADAR_DE_JAULA) private readonly caso: TrasladarDeJaulaUseCase) {}

  @Post(':hospitalizacionId/traslados')
  @ApiOperation({
    summary: 'Traslada una estancia a otra jaula',
    description: 'Rol requerido VETERINARIO.',
  })
  @ApiParam({
    name: 'hospitalizacionId',
    format: 'uuid',
    example: 'f43bfbd0-2060-40ab-8b26-66354693022a',
  })
  @ApiResponse({
    status: 201,
    schema: {
      example: {
        tramoId: '3a5107b4-eaa9-4336-a443-b4475bb271b6',
        desde: '2026-12-12T11:35:00-05:00',
        version: 2,
      },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({
    status: 404,
    description: 'HOSPITALIZACION_NO_ENCONTRADA, JAULA_NO_ENCONTRADA, MASCOTA_NO_ENCONTRADA',
  })
  @ApiResponse({
    status: 409,
    description:
      'HOSPITALIZACION_CERRADA, MISMA_JAULA, VERSION_EN_CONFLICTO, JAULA_FUERA_DE_SERVICIO, JAULA_OCUPADA, TAMANO_NO_COMPATIBLE, REQUIERE_AISLAMIENTO',
  })
  @ApiResponse({ status: 424, description: 'PACIENTES_NO_DISPONIBLE' })
  trasladar(
    @Param('hospitalizacionId') id: string,
    @Body() solicitud: TrasladarDeJaulaDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.trasladar(id, { ...solicitud });
  }
}
