// Feature M2-008
import { Body, Controller, Inject, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsInt } from 'class-validator';
import {
  REGISTRAR_LLEGADA_DEL_PACIENTE,
  type RegistrarLlegadaDelPacienteUseCase,
  type SolicitudLlegada,
} from '../../../../../domain/ports/in/citas/registrar-llegada-del-paciente.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { validarCitaId } from './cita-id.http';
import { EJEMPLO_DETALLE_CITA } from './consultar-agenda.controller';

const DESCRIPCION_ROLES = 'Roles: RECEPCIONISTA, ADMIN_CLINICA.';

class SinParametrosDto {}

class LlegadaDto implements SolicitudLlegada {
  @ApiProperty({ type: 'integer', example: 1 })
  @IsInt({ message: 'Indique la versión actual de la cita como número entero.' })
  version!: number;
}

@ApiTags('Citas')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Sede-Id',
  required: true,
  description: 'UUID de la sede activa.',
  example: '9b0e7a68-f9ae-4783-9d03-0b7c19103ded',
})
@ApiParam({ name: 'citaId', example: EJEMPLO_DETALLE_CITA.citaId, format: 'uuid' })
@ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
@ApiResponse({ status: 404, description: 'CITA_NO_ENCONTRADA' })
@Controller('api/citas/:citaId')
@Roles('RECEPCIONISTA', 'ADMIN_CLINICA')
@RequiereSede()
export class RegistrarLlegadaDelPacienteController {
  constructor(
    @Inject(REGISTRAR_LLEGADA_DEL_PACIENTE)
    private readonly caso: RegistrarLlegadaDelPacienteUseCase,
  ) {}

  @Patch('llegada')
  @ApiOperation({ summary: 'Registra la llegada del paciente', description: DESCRIPCION_ROLES })
  @ApiResponse({
    status: 200,
    schema: { example: { estado: 'EN_SALA', llegadaEn: '2026-12-21T09:50:00-05:00', version: 2 } },
  })
  @ApiResponse({
    status: 409,
    description: 'VERSION_EN_CONFLICTO, TRANSICION_NO_PERMITIDA, CITA_NO_ES_DE_HOY',
  })
  llegada(
    @Param('citaId') citaId: string,
    @Body() solicitud: LlegadaDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.llegada(validarCitaId(citaId), solicitud);
  }

  @Patch('inasistencia')
  @ApiOperation({ summary: 'Marca la inasistencia del paciente', description: DESCRIPCION_ROLES })
  @ApiResponse({ status: 200, schema: { example: { estado: 'NO_ASISTIO', version: 2 } } })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO, TRANSICION_NO_PERMITIDA' })
  inasistencia(
    @Param('citaId') citaId: string,
    @Body() solicitud: LlegadaDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.inasistencia(validarCitaId(citaId), solicitud);
  }
}
