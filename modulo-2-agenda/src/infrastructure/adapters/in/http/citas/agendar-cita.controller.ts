// Feature M2-005
// Feature M2-007
import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsString, IsUUID, Matches, MaxLength, ValidateBy, ValidateIf } from 'class-validator';
import { esFechaYmd } from '../../../../../domain/model/shared/fechas';
import {
  AGENDAR_CITA,
  type AgendarCitaUseCase,
} from '../../../../../domain/ports/in/citas/agendar-cita.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';

const MASCOTA = 'a2b3653d-8a12-4369-8127-d8b5229e7861';
const SERVICIO = '9b0e7a68-f9ae-4783-9d03-0b7c19103ded';
const VETERINARIO = 'e23daae8-cdef-4a32-ae81-0ee8a8ca5362';
const CITA = '62a207cd-df31-4d0e-81b1-d77423f4e6cf';
const INICIO = '2026-12-21T10:00:00-05:00';
const FIN = '2026-12-21T10:30:00-05:00';
const PROGRAMAR = ['RECEPCIONISTA', 'ADMIN_CLINICA'] as const;
const URGENCIA = [...PROGRAMAR, 'VETERINARIO'] as const;

class DisponibilidadDto {
  @ApiProperty({ format: 'uuid', example: SERVICIO })
  @IsUUID(undefined, { message: 'Seleccione un servicio válido.' })
  servicioId!: string;

  @ApiProperty({ format: 'date', example: '2026-12-21' })
  @ValidateBy({
    name: 'fechaLocal',
    validator: {
      validate: esFechaYmd,
      defaultMessage: () => 'Indique una fecha válida en formato AAAA-MM-DD.',
    },
  })
  fecha!: string;

  @ApiPropertyOptional({ format: 'uuid', example: VETERINARIO })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsUUID(undefined, { message: 'Seleccione un veterinario válido.' })
  veterinarioId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    example: CITA,
    description:
      'Cita programada que se está moviendo. Se usa su duración y se excluye de los espacios ocupados.',
  })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsUUID(undefined, { message: 'Seleccione una cita válida.' })
  citaId?: string;
}

class AgendarCitaDto {
  @ApiProperty({ format: 'uuid', example: MASCOTA })
  @IsUUID(undefined, { message: 'Seleccione una mascota válida.' })
  mascotaId!: string;

  @ApiProperty({ format: 'uuid', example: SERVICIO })
  @IsUUID(undefined, { message: 'Seleccione un servicio válido.' })
  servicioId!: string;

  @ApiProperty({ format: 'uuid', example: VETERINARIO })
  @IsUUID(undefined, { message: 'Seleccione un veterinario válido.' })
  veterinarioId!: string;

  @ApiProperty({
    format: 'date-time',
    example: INICIO,
    description: 'Con offset y en un múltiplo de 15 minutos en la hora de la clínica.',
  })
  @IsString({ message: 'Indique la fecha y hora de inicio.' })
  inicio!: string;

  @ApiPropertyOptional({ maxLength: 500, example: 'Consulta de control' })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsString({ message: 'Escriba el motivo como texto.' })
  @MaxLength(500, { message: 'El motivo admite hasta 500 caracteres.' })
  motivo?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsString({ message: 'Escriba las notas como texto.' })
  @MaxLength(500, { message: 'Las notas admiten hasta 500 caracteres.' })
  notas?: string;
}

class UrgenciaDto {
  @ApiProperty({ format: 'uuid', example: MASCOTA })
  @IsUUID(undefined, { message: 'Seleccione una mascota válida.' })
  mascotaId!: string;

  @ApiProperty({ maxLength: 500, example: 'Dificultad para respirar' })
  @IsString({ message: 'Escriba el motivo como texto.' })
  @Matches(/\S/, { message: 'Indique el motivo de la urgencia.' })
  @MaxLength(500, { message: 'El motivo admite hasta 500 caracteres.' })
  motivo!: string;

  @ApiPropertyOptional({ format: 'uuid', example: VETERINARIO })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsUUID(undefined, { message: 'Seleccione un veterinario válido.' })
  veterinarioId?: string;
}

@ApiTags('Citas')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sede-Id', required: true, description: 'UUID de la sede activa.' })
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID de seguimiento de la petición.',
})
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
@ApiResponse({ status: 424, description: 'PACIENTES_NO_DISPONIBLE' })
@Controller('api')
@RequiereSede()
export class AgendarCitaController {
  constructor(@Inject(AGENDAR_CITA) private readonly caso: AgendarCitaUseCase) {}

  @Get('disponibilidad')
  @Roles(...PROGRAMAR)
  @ApiOperation({
    summary: 'Consulta los espacios libres',
    description: 'Roles: RECEPCIONISTA, ADMIN_CLINICA.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        duracionMin: 30,
        espacios: [
          { inicio: INICIO, fin: FIN, veterinarioId: VETERINARIO, veterinarioNombre: 'Dra. Gómez' },
        ],
      },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 404, description: 'SERVICIO_NO_ENCONTRADO, CITA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'SERVICIO_NO_AGENDABLE' })
  disponibilidad(@Query() consulta: DisponibilidadDto) {
    return this.caso.disponibilidad({ ...consulta, citaId: consulta.citaId?.toLowerCase() });
  }

  @Post('citas')
  @Roles(...PROGRAMAR)
  @ApiOperation({
    summary: 'Agenda una cita programada',
    description: 'Roles: RECEPCIONISTA, ADMIN_CLINICA.',
  })
  @ApiResponse({
    status: 201,
    schema: {
      example: { citaId: CITA, estado: 'PROGRAMADA', inicio: INICIO, fin: FIN, version: 1 },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS, CITA_EN_EL_PASADO' })
  @ApiResponse({
    status: 404,
    description: 'MASCOTA_NO_ENCONTRADA, SERVICIO_NO_ENCONTRADO, VETERINARIO_NO_ENCONTRADO',
  })
  @ApiResponse({
    status: 409,
    description:
      'MASCOTA_FALLECIDA, SERVICIO_NO_AGENDABLE, FUERA_DE_HORARIO, HORARIO_OCUPADO, MASCOTA_CON_CITA_EN_ESE_HORARIO',
  })
  agendar(@Body() solicitud: AgendarCitaDto) {
    return this.caso.agendar(solicitud);
  }

  @Post('citas/urgencias')
  @Roles(...URGENCIA)
  @ApiOperation({
    summary: 'Registra una urgencia',
    description: 'Roles: RECEPCIONISTA, ADMIN_CLINICA, VETERINARIO.',
  })
  @ApiResponse({
    status: 201,
    schema: { example: { citaId: CITA, tipo: 'URGENCIA', estado: 'EN_SALA', version: 1 } },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA, VETERINARIO_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'MASCOTA_FALLECIDA' })
  urgencia(@Body() solicitud: UrgenciaDto) {
    return this.caso.urgencia(solicitud);
  }
}
