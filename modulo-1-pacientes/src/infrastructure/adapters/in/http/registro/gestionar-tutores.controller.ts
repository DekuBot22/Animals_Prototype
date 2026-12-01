// Feature M1-003
// «Tutores»: buscar, registrar y editar. Recepcionista y administrador registran y editan; el
// veterinario solo busca. No depende de la sede activa. La clínica sale del token, nunca de la
// ruta. El controller solo traduce HTTP. NFR-001: nada de esto se escribe en logs.
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { TutorNoEncontradoError } from '../../../../../domain/errors/tutor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GESTIONAR_TUTORES_USE_CASE,
  type GestionarTutoresUseCase,
} from '../../../../../domain/ports/in/registro/gestionar-tutores.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  ConsultaTutoresDto,
  EditarTutorDto,
  PaginaTutoresDto,
  RegistrarTutorDto,
  TutorDto,
  TutorRegistradoDto,
} from './tutores.dto';

/** Un identificador que no es un UUID no puede ser el de ningún tutor. */
const IdDeTutor = () =>
  Param('tutorId', new ParseUUIDPipe({ exceptionFactory: () => new TutorNoEncontradoError() }));

@ApiTags('Tutores')
@ApiBearerAuth()
@Controller('api/tutores')
export class GestionarTutoresController {
  constructor(
    @Inject(GESTIONAR_TUTORES_USE_CASE) private readonly casoDeUso: GestionarTutoresUseCase,
  ) {}

  @Get()
  @Roles('RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO')
  @ApiOperation({
    summary: 'Busca tutores',
    description:
      'Roles: RECEPCIONISTA, ADMIN_CLINICA, VETERINARIO (no usa la sede activa). Busca por nombre, apellido o documento con al menos 2 caracteres, sin distinguir tildes ni mayúsculas. Cada resultado trae `version` y los datos para editar.',
  })
  @ApiResponse({ status: 200, type: PaginaTutoresDto })
  @ApiResponse({ status: 400, description: 'BUSQUEDA_MUY_CORTA o DATOS_INVALIDOS (paginación)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  buscar(@UsuarioActual() actor: UsuarioAutenticado, @Query() consulta: ConsultaTutoresDto) {
    return this.casoDeUso.buscar(actor, consulta);
  }

  @Post()
  @Roles('RECEPCIONISTA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Registra un tutor',
    description:
      'Roles: RECEPCIONISTA, ADMIN_CLINICA. El documento es único en la clínica. Con NIT se envía la razón social en `nombres` y sin `apellidos`. Sin `aceptaRecordatorios` el tutor queda sin autorización. No publica evento.',
  })
  @ApiResponse({ status: 201, type: TutorRegistradoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o DOCUMENTO_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (el veterinario no registra tutores)' })
  @ApiResponse({ status: 409, description: 'DOCUMENTO_DUPLICADO' })
  registrar(@UsuarioActual() actor: UsuarioAutenticado, @Body() cuerpo: RegistrarTutorDto) {
    return this.casoDeUso.registrar(actor, cuerpo);
  }

  @Put(':tutorId')
  @HttpCode(200)
  @Roles('RECEPCIONISTA', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Edita un tutor',
    description:
      'Roles: RECEPCIONISTA, ADMIN_CLINICA. Reemplaza los datos (el documento puede corregirse y queda auditado en actualizado_por/actualizado_en); si no se envía `aceptaRecordatorios` se conserva la actual. Si cambia nombre, documento, correo, teléfono o la autorización, publica `TUTOR_ACTUALIZADO` (pacientes.tutor.actualizado) por el outbox en la misma transacción.',
  })
  @ApiResponse({ status: 200, type: TutorDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o DOCUMENTO_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (el veterinario no edita tutores)' })
  @ApiResponse({ status: 404, description: 'TUTOR_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'DOCUMENTO_DUPLICADO o VERSION_EN_CONFLICTO' })
  editar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeTutor() tutorId: string,
    @Body() cuerpo: EditarTutorDto,
  ) {
    return this.casoDeUso.editar(actor, tutorId, cuerpo);
  }
}
