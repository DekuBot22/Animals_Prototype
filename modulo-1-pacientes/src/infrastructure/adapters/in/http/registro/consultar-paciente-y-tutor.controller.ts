// Feature M1-006
// S-M1-01 «Consultar paciente y tutor»: tres consultas de solo lectura que usan M2 (agendar,
// llegada, hospitalizar), M3 (facturar) y las pantallas de M1, con el token del usuario. Roles:
// recepción, veterinaria, caja y administración de la clínica. No depende de la sede activa. La
// clínica sale del token. El controller solo traduce HTTP.
import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { MascotaNoEncontradaError } from '../../../../../domain/errors/mascota-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../../../domain/errors/tutor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_PACIENTE_Y_TUTOR_USE_CASE,
  type ConsultarPacienteYTutorUseCase,
} from '../../../../../domain/ports/in/registro/consultar-paciente-y-tutor.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaPacientesDto,
  FichaPacienteDto,
  PaginaPacientesDto,
  TutorFacturacionDto,
} from './pacientes.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna mascota ni tutor. */
const IdDeMascota = () =>
  Param('mascotaId', new ParseUUIDPipe({ exceptionFactory: () => new MascotaNoEncontradaError() }));
const IdDeTutor = () =>
  Param('tutorId', new ParseUUIDPipe({ exceptionFactory: () => new TutorNoEncontradoError() }));

const ROLES = ['RECEPCIONISTA', 'VETERINARIO', 'CAJERO', 'ADMIN_CLINICA'] as const;

@ApiTags('Consultar paciente y tutor (S-M1-01)')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Modulo-Cliente',
  required: false,
  description: 'Módulo que consulta (AGENDA, FACTURACION...); informativa.',
  example: 'AGENDA',
})
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'UUID para seguir la petición entre módulos; se devuelve en la respuesta.',
})
@Controller('api')
export class ConsultarPacienteYTutorController {
  constructor(
    @Inject(CONSULTAR_PACIENTE_Y_TUTOR_USE_CASE)
    private readonly casoDeUso: ConsultarPacienteYTutorUseCase,
  ) {}

  @Get('pacientes')
  @Roles(...ROLES)
  @ApiOperation({
    summary: 'Busca pacientes (S-M1-01)',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA (no usa la sede activa). Busca por nombre de la mascota, nombre o documento del tutor, microchip o número de historia con al menos 2 caracteres, sin distinguir tildes ni mayúsculas. Las mascotas FALLECIDA aparecen con su estado. Máximo 100 por página.',
  })
  @ApiResponse({ status: 200, type: PaginaPacientesDto })
  @ApiResponse({ status: 400, description: 'BUSQUEDA_MUY_CORTA o DATOS_INVALIDOS (paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  buscar(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: ConsultaPacientesDto) {
    return this.casoDeUso.buscar(actor, consulta);
  }

  @Get('pacientes/:mascotaId')
  @Roles(...ROLES)
  @ApiOperation({
    summary: 'Ficha resumida de un paciente (S-M1-01)',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA. La mascota con su estado y sus alertas (ALERGIA, CONDICION_CRONICA, COMPORTAMIENTO) y los datos de contacto de su tutor. No incluye datos clínicos. Una mascota de otra clínica responde 404 como si no existiera.',
  })
  @ApiResponse({ status: 200, type: FichaPacienteDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA' })
  ficha(@UsuarioActual() actor: UsuarioAutenticado, @IdDeMascota() mascotaId: string) {
    return this.casoDeUso.fichaDelPaciente(actor, mascotaId);
  }

  @Get('tutores/:tutorId')
  @Roles(...ROLES)
  @ApiOperation({
    summary: 'Datos de contacto y facturación de un tutor (S-M1-01)',
    description:
      'Roles: RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA. Documento, dirección, ciudad, correo, teléfono y autorización de recordatorios vigentes. Un tutor de otra clínica responde 404 como si no existiera.',
  })
  @ApiResponse({ status: 200, type: TutorFacturacionDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'TUTOR_NO_ENCONTRADO' })
  tutor(@UsuarioActual() actor: UsuarioAutenticado, @IdDeTutor() tutorId: string) {
    return this.casoDeUso.tutor(actor, tutorId);
  }
}
