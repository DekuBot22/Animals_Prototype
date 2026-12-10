// Feature M2-003
import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { MINIMO_BUSQUEDA_PACIENTES } from '../../../../../application/services/citas/consultar-paciente-y-tutor-m1.service';
import { MascotaNoEncontradaError } from '../../../../../domain/errors/mascota-no-encontrada.error';
import {
  CONSULTAR_PACIENTE_Y_TUTOR_M1,
  type ConsultarPacienteYTutorM1UseCase,
} from '../../../../../domain/ports/in/citas/consultar-paciente-y-tutor-m1.use-case';
import { Roles } from '../../../../auth/decoradores';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

class ConsultaMascotasDto extends ConsultaPaginadaDto {
  @ApiProperty({ minLength: MINIMO_BUSQUEDA_PACIENTES, example: 'lun' })
  @IsString({ message: 'Escriba el término de búsqueda.' })
  q!: string;
}

const ROLES = ['RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA'] as const;
const mascota = {
  mascotaId: 'a2b3653d-8a12-4369-8127-d8b5229e7861',
  numeroHistoria: 'HC-000001',
  nombre: 'Luna',
  especie: { codigo: 'CANINO', nombre: 'Canino' },
  raza: null,
  tamano: 'MEDIANO',
  estado: 'ACTIVA',
};
const tutor = {
  tutorId: '69f36280-ace6-4287-a115-4104d8a03712',
  nombre: 'Ana Gómez',
  tipoDocumento: 'CC',
  numeroDocumento: '10823',
  telefono: '3001234567',
};

@ApiTags('Pacientes en Agenda')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID de seguimiento de la petición.',
})
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 403, description: 'PROHIBIDO' })
@ApiResponse({ status: 424, description: 'PACIENTES_NO_DISPONIBLE' })
@Controller('api/pacientes/mascotas')
@Roles(...ROLES)
export class ConsultarPacienteYTutorM1Controller {
  constructor(
    @Inject(CONSULTAR_PACIENTE_Y_TUTOR_M1)
    private readonly casoDeUso: ConsultarPacienteYTutorM1UseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Busca mascotas en Pacientes',
    description: 'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. Incluye mascotas fallecidas.',
  })
  @ApiResponse({
    status: 200,
    content: {
      'application/json': {
        example: { items: [{ ...mascota, tutor }], pagina: 1, tamanoPagina: 20, total: 1 },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  buscar(@Query() { q, pagina, tamanoPagina }: ConsultaMascotasDto) {
    return this.casoDeUso.buscarMascotas(q, { pagina, tamanoPagina });
  }

  @Get(':mascotaId')
  @ApiOperation({
    summary: 'Consulta la ficha con alertas y tutor',
    description: 'Roles: RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA. Incluye mascotas fallecidas.',
  })
  @ApiParam({
    name: 'mascotaId',
    schema: { type: 'string', format: 'uuid' },
    example: mascota.mascotaId,
  })
  @ApiResponse({
    status: 200,
    content: {
      'application/json': {
        example: {
          mascota: {
            ...mascota,
            sexo: 'HEMBRA',
            fechaNacimiento: '2021-10-31',
            pesoKg: '12.00',
            esterilizado: true,
            alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
          },
          tutor: { ...tutor, email: 'ana@example.test', aceptaRecordatorios: true },
        },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA' })
  ficha(
    @Param(
      'mascotaId',
      new ParseUUIDPipe({ exceptionFactory: () => new MascotaNoEncontradaError() }),
    )
    mascotaId: string,
  ) {
    return this.casoDeUso.obtenerFicha(mascotaId);
  }
}
