// Feature M2-015
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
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
import { MOTIVOS_ALTA } from '../../../../../domain/model/hospitalizacion/alta';
import {
  REGISTRAR_ALTA_HOSPITALARIA,
  type RegistrarAltaHospitalariaUseCase,
} from '../../../../../domain/ports/in/hospitalizacion/registrar-alta-hospitalaria.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';

class SinParametrosDto {}

class RegistrarAltaHospitalariaDto {
  @ApiProperty({ enum: [...MOTIVOS_ALTA], example: 'MEJORIA' })
  @Allow()
  motivoAlta!: unknown;

  @ApiPropertyOptional({ type: String, maxLength: 2000, example: 'Control en siete días.' })
  @Allow()
  indicaciones?: unknown;

  @ApiProperty({ type: 'integer', example: 1 })
  @Allow()
  version!: unknown;
}

const noches = [
  { fecha: '2026-12-02', jaulaCodigo: 'G-03', area: 'GENERAL', tarifaNoche: '80000.00' },
  { fecha: '2026-12-03', jaulaCodigo: 'UCI-01', area: 'UCI', tarifaNoche: '150000.00' },
];

@ApiTags('Hospitalización')
@ApiBearerAuth()
@ApiParam({
  name: 'hospitalizacionId',
  format: 'uuid',
  example: '0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b3c',
})
@ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 404, description: 'HOSPITALIZACION_NO_ENCONTRADA' })
@Controller('api/hospitalizaciones')
export class RegistrarAltaHospitalariaController {
  constructor(
    @Inject(REGISTRAR_ALTA_HOSPITALARIA) private readonly caso: RegistrarAltaHospitalariaUseCase,
  ) {}

  @Post(':hospitalizacionId/alta')
  @Roles('VETERINARIO')
  @RequiereSede()
  @HttpCode(200)
  @ApiOperation({ summary: 'Registra el alta hospitalaria', description: 'Rol VETERINARIO.' })
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'UUID de la sede activa.',
    example: '5d2c1b0a-9f8e-4d7c-6b5a-4f3e2d1c0b9a',
  })
  @ApiResponse({
    status: 200,
    schema: { example: { altaEn: '2026-12-04T11:00:00-05:00', noches } },
  })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 409, description: 'HOSPITALIZACION_CERRADA, VERSION_EN_CONFLICTO' })
  registrar(
    @Param('hospitalizacionId') id: string,
    @Body() solicitud: RegistrarAltaHospitalariaDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.registrar(id, { ...solicitud });
  }

  @Get(':hospitalizacionId/liquidacion-previa')
  @Roles('VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Estima las noches y el precio base del alta',
    description: 'Roles VETERINARIO y ADMIN_CLINICA. La consulta acepta las sedes del token.',
  })
  @ApiResponse({ status: 200, schema: { example: { noches, totalBase: '230000.00' } } })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 409, description: 'HOSPITALIZACION_CERRADA' })
  previa(@Param('hospitalizacionId') id: string, @Query() _consulta: SinParametrosDto) {
    return this.caso.previa(id);
  }
}
