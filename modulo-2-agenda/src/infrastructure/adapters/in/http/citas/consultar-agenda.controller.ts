// Feature M2-006
// Feature M2-007
// Feature M2-008
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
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
import { IsIn, IsString, IsUUID, ValidateIf } from 'class-validator';
import { validarCitaId } from './cita-id.http';
import { ESTADOS_AGENDA, type EstadoAgenda } from '../../../../../domain/model/citas/agenda';
import {
  CONSULTAR_AGENDA,
  type ConsultaAgenda,
  type ConsultarAgendaUseCase,
} from '../../../../../domain/ports/in/citas/consultar-agenda.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';

const ROLES = ['RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA'] as const;
const CITA = '62a207cd-df31-4d0e-81b1-d77423f4e6cf';
const SEDE = '9b0e7a68-f9ae-4783-9d03-0b7c19103ded';
const VETERINARIO = {
  veterinarioId: 'e23daae8-cdef-4a32-ae81-0ee8a8ca5362',
  nombre: 'Dra. Gómez',
  activo: true,
};
const MASCOTA = { mascotaId: 'a2b3653d-8a12-4369-8127-d8b5229e7861', nombre: 'Luna' };
const { veterinarioId } = VETERINARIO;
const EJEMPLO = {
  citaId: CITA,
  tipo: 'PROGRAMADA',
  estado: 'PROGRAMADA',
  inicio: '2026-12-21T10:00:00-05:00',
  fin: '2026-12-21T10:30:00-05:00',
  llegadaEn: null,
  version: 1,
  veterinario: VETERINARIO,
  servicio: { servicioId: 'e8ae1af6-5952-42db-9ef7-e60654b9b930', nombre: 'Consulta general' },
};

export const EJEMPLO_DETALLE_CITA = {
  ...EJEMPLO,
  mascota: {
    ...MASCOTA,
    especie: 'Canino',
    alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
  },
  tutor: {
    tutorId: 'f24fd6a1-77ff-440c-a624-5f7c39f426ae',
    nombre: 'Ana Pérez',
    email: null,
    telefono: '3001234567',
  },
  motivo: 'Control',
  notas: null,
};

class ConsultaAgendaDto implements ConsultaAgenda {
  @ApiProperty({
    format: 'date',
    example: '2026-12-21',
    description: 'Primer día local, incluido.',
  })
  @IsString({ message: 'Indique la fecha inicial en formato AAAA-MM-DD.' })
  desde!: string;

  @ApiProperty({
    format: 'date',
    example: '2026-12-27',
    description: 'Último día local, incluido. El rango admite 31 días.',
  })
  @IsString({ message: 'Indique la fecha final en formato AAAA-MM-DD.' })
  hasta!: string;

  @ApiPropertyOptional({ format: 'uuid', example: veterinarioId })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsUUID(undefined, { message: 'Seleccione un veterinario válido.' })
  veterinarioId?: string;

  @ApiPropertyOptional({ enum: [...ESTADOS_AGENDA], example: 'PROGRAMADA' })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsIn(ESTADOS_AGENDA, { message: 'Seleccione un estado de cita válido.' })
  estado?: EstadoAgenda;
}

@ApiTags('Citas')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID de seguimiento de la petición.',
})
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@Controller('api/citas')
@Roles(...ROLES)
export class ConsultarAgendaController {
  constructor(@Inject(CONSULTAR_AGENDA) private readonly caso: ConsultarAgendaUseCase) {}

  @Get()
  @RequiereSede()
  @ApiOperation({
    summary: 'Consulta la agenda de la sede',
    description: 'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA.',
  })
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'UUID de la sede activa.',
    example: SEDE,
  })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        items: [{ ...EJEMPLO, mascota: MASCOTA, tutorNombre: 'Ana Pérez' }],
        veterinarios: [VETERINARIO],
        franjas: [{ veterinarioId, diaSemana: 1, horaInicio: '08:00', horaFin: '12:00' }],
        bloqueos: [
          {
            bloqueoId: 'a01b8587-6ed8-4997-89ab-3793cfe271bd',
            veterinarioId,
            inicio: '2026-12-21T11:00:00-05:00',
            fin: '2026-12-21T12:00:00-05:00',
            motivo: 'PERMISO',
          },
        ],
      },
    },
  })
  listar(@Query() consulta: ConsultaAgendaDto) {
    return this.caso.listar({ ...consulta, veterinarioId: consulta.veterinarioId?.toLowerCase() });
  }

  @Get(':citaId')
  @ApiOperation({
    summary: 'Consulta el detalle de una cita',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. La sede de la cita debe figurar en el token.',
  })
  @ApiParam({ name: 'citaId', example: CITA, format: 'uuid' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'CITA_NO_ENCONTRADA' })
  @ApiResponse({
    status: 200,
    schema: {
      example: EJEMPLO_DETALLE_CITA,
    },
  })
  detalle(@Param('citaId') citaId: string) {
    return this.caso.detalle(validarCitaId(citaId));
  }
}
