// Feature M2-012
import { Body, Controller, Inject, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Allow } from 'class-validator';
import {
  REGISTRAR_INGRESO_A_HOSPITALIZACION,
  type RegistrarIngresoAHospitalizacionUseCase,
} from '../../../../../domain/ports/in/hospitalizacion/registrar-ingreso-a-hospitalizacion.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';

class SinParametrosDto {}

class RegistrarIngresoDto {
  @ApiProperty({ type: String, format: 'uuid', example: 'a2b3653d-8a12-4369-8127-d8b5229e7861' })
  @Allow()
  mascotaId!: unknown;

  @ApiProperty({ type: String, format: 'uuid', example: 'f797c5d7-555d-4d2f-989e-cbc34da58981' })
  @Allow()
  jaulaId!: unknown;

  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: 1000,
    example: 'Observación posoperatoria',
  })
  @Allow()
  motivo!: unknown;

  @ApiPropertyOptional({ type: String, maxLength: 1000, example: 'Posoperatorio estable' })
  @Allow()
  diagnosticoIngreso?: unknown;

  @ApiProperty({ type: Boolean, example: false })
  @Allow()
  infeccioso!: unknown;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    example: '12db24d6-3260-4e67-8773-0e3b61d72c97',
  })
  @Allow()
  atencionId?: unknown;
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
export class RegistrarIngresoAHospitalizacionController {
  constructor(
    @Inject(REGISTRAR_INGRESO_A_HOSPITALIZACION)
    private readonly caso: RegistrarIngresoAHospitalizacionUseCase,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registra un ingreso a hospitalización',
    description: 'Rol requerido VETERINARIO.',
  })
  @ApiResponse({
    status: 201,
    schema: {
      example: {
        hospitalizacionId: 'f43bfbd0-2060-40ab-8b26-66354693022a',
        tramoId: '3a5107b4-eaa9-4336-a443-b4475bb271b6',
        ingresoEn: '2026-12-12T11:35:00-05:00',
        version: 1,
      },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA, JAULA_NO_ENCONTRADA' })
  @ApiResponse({
    status: 409,
    description:
      'MASCOTA_FALLECIDA, MASCOTA_YA_HOSPITALIZADA, JAULA_FUERA_DE_SERVICIO, JAULA_OCUPADA, TAMANO_NO_COMPATIBLE, REQUIERE_AISLAMIENTO',
  })
  @ApiResponse({ status: 424, description: 'PACIENTES_NO_DISPONIBLE' })
  registrar(@Body() solicitud: RegistrarIngresoDto, @Query() _consulta: SinParametrosDto) {
    return this.caso.registrar({ ...solicitud });
  }
}
