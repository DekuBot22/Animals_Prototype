// Feature M2-013
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import {
  ESTADOS_HOSPITALIZACION,
  type EstadoHospitalizacion,
} from '../../../../../domain/model/hospitalizacion/tablero';
import {
  CONSULTAR_TABLERO_DE_HOSPITALIZACION,
  type ConsultarTableroDeHospitalizacionUseCase,
} from '../../../../../domain/ports/in/hospitalizacion/consultar-tablero-de-hospitalizacion.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

const ROLES_TABLERO = ['VETERINARIO', 'RECEPCIONISTA', 'ADMIN_CLINICA'] as const;
const ROLES_HISTORIAL = ['VETERINARIO', 'ADMIN_CLINICA'] as const;
const SEDE_ID = '9b0e7a68-f9ae-4783-9d03-0b7c19103ded';
const ESTANCIA_ID = 'f43bfbd0-2060-40ab-8b26-66354693022a';
const JAULA = { jaulaId: 'f797c5d7-555d-4d2f-989e-cbc34da58981', codigo: 'G-01' };
const OCUPANTE = {
  hospitalizacionId: ESTANCIA_ID,
  mascota: {
    mascotaId: 'a2b3653d-8a12-4369-8127-d8b5229e7861',
    nombre: 'Luna',
    especieNombre: 'Canino',
  },
  alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
  tutorNombre: 'Ana Pérez',
  ingresoEn: '2026-11-12T11:35:00-05:00',
  noches: 2,
  infeccioso: false,
  veterinario: { veterinarioId: '12db24d6-3260-4e67-8773-0e3b61d72c97', nombre: 'Dra. Gómez' },
  requiereAlta: false,
  motivoRequiereAlta: null,
};
const ESTANCIA = {
  hospitalizacionId: ESTANCIA_ID,
  sedeId: SEDE_ID,
  mascota: OCUPANTE.mascota,
  ingresoEn: OCUPANTE.ingresoEn,
  altaEn: '2026-11-14T11:35:00-05:00',
  motivoAlta: 'MEJORIA',
  noches: 2,
  estado: 'CERRADA',
};

class SinParametrosDto {}

class ConsultaHistorialDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ enum: [...ESTADOS_HOSPITALIZACION], example: 'CERRADA' })
  @IsOptional()
  @IsIn(ESTADOS_HOSPITALIZACION, { message: 'Seleccione un estado de estancia válido.' })
  estado?: EstadoHospitalizacion;

  @ApiPropertyOptional({
    format: 'date',
    example: '2026-11-01',
    description: 'Primer día local incluido.',
  })
  @IsOptional()
  @IsString({ message: 'Indique una fecha válida en formato AAAA-MM-DD.' })
  desde?: string;

  @ApiPropertyOptional({
    format: 'date',
    example: '2026-11-30',
    description: 'Último día local incluido.',
  })
  @IsOptional()
  @IsString({ message: 'Indique una fecha válida en formato AAAA-MM-DD.' })
  hasta?: string;
}

@ApiTags('Hospitalización')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID de seguimiento de la petición.',
})
@ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 422, description: 'ERROR_INESPERADO' })
@Controller('api')
export class ConsultarTableroDeHospitalizacionController {
  constructor(
    @Inject(CONSULTAR_TABLERO_DE_HOSPITALIZACION)
    private readonly caso: ConsultarTableroDeHospitalizacionUseCase,
  ) {}

  @Get('hospitalizacion/tablero')
  @RequiereSede()
  @Roles(...ROLES_TABLERO)
  @ApiOperation({
    summary: 'Consulta el tablero de la sede activa',
    description: 'Roles requeridos ' + ROLES_TABLERO.join(', ') + '.',
  })
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    example: SEDE_ID,
    description: 'UUID de la sede activa.',
  })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        areas: [
          {
            area: 'GENERAL',
            jaulas: [
              {
                ...JAULA,
                estado: 'ACTIVA',
                ocupante: {
                  ...OCUPANTE,
                  urlEvolucion: `https://pacientes.example.com/atenciones?mascotaId=${OCUPANTE.mascota.mascotaId}&hospitalizacionId=${ESTANCIA_ID}`,
                },
              },
            ],
          },
        ],
      },
    },
  })
  tablero(@Query() _consulta: SinParametrosDto) {
    return this.caso.tablero();
  }

  @Get('hospitalizaciones/:hospitalizacionId')
  @Roles(...ROLES_TABLERO)
  @ApiOperation({
    summary: 'Consulta el detalle de una estancia',
    description:
      'Roles requeridos ' +
      ROLES_TABLERO.join(', ') +
      '. La sede de la estancia debe figurar en el token.',
  })
  @ApiParam({ name: 'hospitalizacionId', format: 'uuid', example: ESTANCIA_ID })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'HOSPITALIZACION_NO_ENCONTRADA' })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        ...OCUPANTE,
        ...ESTANCIA,
        motivo: 'Observación posoperatoria',
        diagnosticoIngreso: null,
        indicacionesAlta: null,
        atencionOrigenId: null,
        tutor: {
          tutorId: 'f24fd6a1-77ff-440c-a624-5f7c39f426ae',
          nombre: OCUPANTE.tutorNombre,
          tipoDocumento: 'CC',
          numeroDocumento: '12345678',
        },
        version: 3,
        tramos: [
          {
            tramoId: '3a5107b4-eaa9-4336-a443-b4475bb271b6',
            jaulaId: JAULA.jaulaId,
            jaulaCodigo: JAULA.codigo,
            area: 'GENERAL',
            tarifaNoche: '85000.00',
            categoriaImpuesto: 'GENERAL',
            desde: ESTANCIA.ingresoEn,
            hasta: ESTANCIA.altaEn,
            motivoTraslado: null,
          },
        ],
      },
    },
  })
  detalle(@Param('hospitalizacionId') id: string, @Query() _consulta: SinParametrosDto) {
    return this.caso.detalle(id);
  }

  @Get('hospitalizaciones')
  @Roles(...ROLES_HISTORIAL)
  @ApiOperation({
    summary: 'Consulta el historial de hospitalizaciones',
    description:
      'Roles requeridos ' +
      ROLES_HISTORIAL.join(', ') +
      '. Las estancias se solapan con las fechas consultadas.',
  })
  @ApiHeader({
    name: 'X-Sede-Id',
    required: false,
    example: SEDE_ID,
    description: 'UUID de una sede del token. Si se omite, se consultan todas las sedes del token.',
  })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        items: [{ ...ESTANCIA, jaula: { ...JAULA, area: 'GENERAL' } }],
        pagina: 1,
        tamanoPagina: 20,
        total: 1,
      },
    },
  })
  historial(@Query() consulta: ConsultaHistorialDto) {
    return this.caso.historial(consulta);
  }
}
