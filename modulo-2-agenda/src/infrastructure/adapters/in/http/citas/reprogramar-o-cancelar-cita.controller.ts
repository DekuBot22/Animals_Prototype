// Feature M2-007
import { Body, Controller, Get, Inject, Param, Patch, Query } from '@nestjs/common';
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
import { IsInt, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import {
  MAX_OBSERVACION_CITA,
  MOTIVOS_CANCELACION_MANUAL,
} from '../../../../../domain/model/citas/cambio-cita';
import {
  REPROGRAMAR_O_CANCELAR_CITA,
  type ReprogramarOCancelarCitaUseCase,
  type SolicitudCancelacion,
  type SolicitudReprogramacion,
} from '../../../../../domain/ports/in/citas/reprogramar-o-cancelar-cita.use-case';
import { Roles } from '../../../../auth/decoradores';
import { validarCitaId } from './cita-id.http';
import { EJEMPLO_DETALLE_CITA } from './consultar-agenda.controller';

const PROGRAMAR = ['RECEPCIONISTA', 'ADMIN_CLINICA'] as const;
const AGENDA = [...PROGRAMAR, 'VETERINARIO'] as const;
const INICIO_NUEVO = '2026-12-21T15:00:00-05:00';

class SinParametrosDto {}

class CambioDto {
  @ApiProperty({ type: 'integer', example: 1 })
  @IsInt({ message: 'Indique la versión actual de la cita como número entero.' })
  version!: number;

  @ApiPropertyOptional({
    maxLength: MAX_OBSERVACION_CITA,
    example: 'El tutor pidió cambiar la hora.',
  })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsString({ message: 'Escriba la observación como texto.' })
  @MaxLength(MAX_OBSERVACION_CITA, { message: 'La observación admite hasta 500 caracteres.' })
  observacion?: string;
}

class ReprogramarDto extends CambioDto implements SolicitudReprogramacion {
  @ApiProperty({
    format: 'date-time',
    example: INICIO_NUEVO,
    description: 'Fecha y hora con offset, en un múltiplo local de 15 minutos.',
  })
  @IsString({ message: 'Indique la fecha y hora de inicio.' })
  inicio!: string;

  @ApiPropertyOptional({ format: 'uuid', example: EJEMPLO_DETALLE_CITA.veterinario.veterinarioId })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsUUID(undefined, { message: 'Seleccione un veterinario válido.' })
  veterinarioId?: string;
}

class CancelarDto extends CambioDto implements SolicitudCancelacion {
  @ApiProperty({
    enum: [...MOTIVOS_CANCELACION_MANUAL],
    example: 'SOLICITUD_TUTOR',
    description: 'El motivo OTRO requiere una observación.',
  })
  @IsString({ message: 'Seleccione un motivo de cancelación válido.' })
  motivo!: string;
}

@ApiTags('Citas')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID de seguimiento de la petición.',
})
@ApiParam({ name: 'citaId', example: EJEMPLO_DETALLE_CITA.citaId, format: 'uuid' })
@ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 403, description: 'PROHIBIDO' })
@ApiResponse({ status: 404, description: 'CITA_NO_ENCONTRADA' })
@Controller('api/citas/:citaId')
export class ReprogramarOCancelarCitaController {
  constructor(
    @Inject(REPROGRAMAR_O_CANCELAR_CITA) private readonly caso: ReprogramarOCancelarCitaUseCase,
  ) {}

  @Patch('reprogramar')
  @Roles(...PROGRAMAR)
  @ApiOperation({
    summary: 'Reprograma una cita',
    description:
      'Roles: RECEPCIONISTA, ADMIN_CLINICA. La sede de la cita debe figurar en el token.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        ...EJEMPLO_DETALLE_CITA,
        version: 2,
        inicio: INICIO_NUEVO,
        fin: '2026-12-21T15:30:00-05:00',
      },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS, CITA_EN_EL_PASADO' })
  @ApiResponse({ status: 404, description: 'CITA_NO_ENCONTRADA, VETERINARIO_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description:
      'VERSION_EN_CONFLICTO, TRANSICION_NO_PERMITIDA, FUERA_DE_HORARIO, HORARIO_OCUPADO, MASCOTA_CON_CITA_EN_ESE_HORARIO',
  })
  reprogramar(
    @Param('citaId') citaId: string,
    @Body() solicitud: ReprogramarDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.reprogramar(validarCitaId(citaId), {
      ...solicitud,
      veterinarioId: solicitud.veterinarioId?.toLowerCase(),
    });
  }

  @Patch('cancelar')
  @Roles(...PROGRAMAR)
  @ApiOperation({
    summary: 'Cancela una cita',
    description:
      'Roles: RECEPCIONISTA, ADMIN_CLINICA. La sede de la cita debe figurar en el token.',
  })
  @ApiResponse({
    status: 200,
    schema: { example: { ...EJEMPLO_DETALLE_CITA, estado: 'CANCELADA', version: 2 } },
  })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO, TRANSICION_NO_PERMITIDA' })
  cancelar(
    @Param('citaId') citaId: string,
    @Body() solicitud: CancelarDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.cancelar(validarCitaId(citaId), solicitud);
  }

  @Get('cambios')
  @Roles(...AGENDA)
  @ApiOperation({
    summary: 'Consulta el historial de cambios de una cita',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. La sede de la cita debe figurar en el token.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        items: [
          {
            cambioId: '9f5dd81d-b242-4c98-9d83-0eb8f60e1ad4',
            tipo: 'REPROGRAMACION',
            inicioAnterior: EJEMPLO_DETALLE_CITA.inicio,
            inicioNuevo: INICIO_NUEVO,
            veterinarioAnterior: {
              veterinarioId: EJEMPLO_DETALLE_CITA.veterinario.veterinarioId,
              nombre: 'Dra. Gómez',
            },
            veterinarioNuevo: {
              veterinarioId: EJEMPLO_DETALLE_CITA.veterinario.veterinarioId,
              nombre: 'Dra. Gómez',
            },
            motivo: null,
            observacion: 'El tutor pidió cambiar la hora.',
            registradoPor: {
              usuarioId: 'c928bb4a-2643-45d0-b175-080f4fb02bfa',
              nombre: 'Ana Pérez',
            },
            registradoEn: '2026-12-20T12:30:00-05:00',
          },
        ],
      },
    },
  })
  cambios(@Param('citaId') citaId: string, @Query() _consulta: SinParametrosDto) {
    return this.caso.cambios(validarCitaId(citaId));
  }
}
