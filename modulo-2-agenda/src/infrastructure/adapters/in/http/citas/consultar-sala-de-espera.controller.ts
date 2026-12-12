// Feature M2-009
import { Body, Controller, Get, Inject, Param, Patch, Query } from '@nestjs/common';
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
  CONSULTAR_SALA_DE_ESPERA,
  type ConsultarSalaDeEsperaUseCase,
  type SolicitudSalaEspera,
} from '../../../../../domain/ports/in/citas/consultar-sala-de-espera.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { validarCitaId } from './cita-id.http';
import { EJEMPLO_DETALLE_CITA } from './consultar-agenda.controller';

class SinParametrosDto {}

class VersionSalaEsperaDto implements SolicitudSalaEspera {
  @ApiProperty({ type: 'integer', example: 2 })
  @IsInt({ message: 'Indique la versión actual de la cita como número entero.' })
  version!: number;
}

const sedeNoPermitida = 'PROHIBIDO, SEDE_NO_PERMITIDA';
const conflicto = 'TRANSICION_NO_PERMITIDA, VERSION_EN_CONFLICTO';
const citaEjemplo = { name: 'citaId', example: EJEMPLO_DETALLE_CITA.citaId, format: 'uuid' };

@ApiTags('Sala de espera')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Sede-Id',
  required: true,
  description: 'UUID de la sede activa.',
  example: '9b0e7a68-f9ae-4783-9d03-0b7c19103ded',
})
@ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 422, description: 'ERROR_INESPERADO' })
@Controller('api')
@RequiereSede()
export class ConsultarSalaDeEsperaController {
  constructor(
    @Inject(CONSULTAR_SALA_DE_ESPERA) private readonly caso: ConsultarSalaDeEsperaUseCase,
  ) {}

  @Get('sala-espera')
  @Roles('VETERINARIO', 'RECEPCIONISTA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Consulta la sala de espera de hoy',
    description: 'Roles: VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA.',
  })
  @ApiResponse({ status: 403, description: sedeNoPermitida })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        items: [
          {
            citaId: EJEMPLO_DETALLE_CITA.citaId,
            tipo: 'PROGRAMADA',
            estado: 'EN_SALA',
            mascota: {
              mascotaId: EJEMPLO_DETALLE_CITA.mascota.mascotaId,
              nombre: 'Luna',
              especie: 'Canino',
            },
            alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
            tutorNombre: 'Andrea Pérez',
            servicio: EJEMPLO_DETALLE_CITA.servicio,
            veterinarioAsignado: {
              veterinarioId: EJEMPLO_DETALLE_CITA.veterinario.veterinarioId,
              nombre: EJEMPLO_DETALLE_CITA.veterinario.nombre,
            },
            atiende: null,
            llegadaEn: '2026-12-21T09:50:00-05:00',
            minutosEspera: 10,
            version: 2,
          },
        ],
      },
    },
  })
  listar(@Query() _consulta: SinParametrosDto) {
    return this.caso.listar();
  }

  @Patch('citas/:citaId/atender')
  @Roles('VETERINARIO')
  @ApiOperation({ summary: 'Toma una cita en sala', description: 'Rol: VETERINARIO.' })
  @ApiParam(citaEjemplo)
  @ApiResponse({ status: 403, description: sedeNoPermitida })
  @ApiResponse({ status: 404, description: 'CITA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: conflicto })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        estado: 'EN_ATENCION',
        urlAtencion:
          'https://pacientes.example/atenciones?mascotaId=' +
          EJEMPLO_DETALLE_CITA.mascota.mascotaId +
          '&citaId=' +
          EJEMPLO_DETALLE_CITA.citaId,
        version: 3,
      },
    },
  })
  atender(
    @Param('citaId') citaId: string,
    @Body() solicitud: VersionSalaEsperaDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.atender(validarCitaId(citaId), solicitud);
  }

  @Patch('citas/:citaId/devolver-a-sala')
  @Roles('VETERINARIO')
  @ApiOperation({ summary: 'Devuelve una cita a la sala', description: 'Rol: VETERINARIO.' })
  @ApiParam(citaEjemplo)
  @ApiResponse({ status: 403, description: sedeNoPermitida + ', NO_ES_QUIEN_ATIENDE' })
  @ApiResponse({ status: 404, description: 'CITA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: conflicto })
  @ApiResponse({ status: 200, schema: { example: { estado: 'EN_SALA', version: 4 } } })
  devolver(
    @Param('citaId') citaId: string,
    @Body() solicitud: VersionSalaEsperaDto,
    @Query() _consulta: SinParametrosDto,
  ) {
    return this.caso.devolver(validarCitaId(citaId), solicitud);
  }
}
