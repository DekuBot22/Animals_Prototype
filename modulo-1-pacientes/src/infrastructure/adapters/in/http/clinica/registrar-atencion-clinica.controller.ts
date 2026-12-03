// Feature M1-009
// «Atención clínica»: el veterinario abre, edita, finaliza y descarta atenciones y lista «Mis
// borradores». Solo `POST /api/atenciones` usa la sede activa. La clínica, la sede y el veterinario
// salen del token y de `X-Sede-Id`, nunca del cuerpo. El controller solo traduce HTTP; el autor, la
// clínica y el estado se validan en el caso de uso (regla 6 de la plataforma).
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AtencionNoEncontradaError } from '../../../../../domain/errors/atencion-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  REGISTRAR_ATENCION_CLINICA_USE_CASE,
  type RegistrarAtencionClinicaUseCase,
} from '../../../../../domain/ports/in/clinica/registrar-atencion-clinica.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  AtencionDetalleDto,
  AtencionFinalizadaRespuestaDto,
  AtencionIniciadaDto,
  BorradoresRespuestaDto,
  BorradorGuardadoDto,
  ConsultaDeBorradoresDto,
  FinalizarAtencionDto,
  GuardarBorradorDto,
  IniciarAtencionDto,
} from './atenciones.dto';

const ID_DE_ATENCION = new ParseUUIDPipe({
  exceptionFactory: () => new AtencionNoEncontradaError(),
});

@ApiTags('Atención clínica')
@ApiBearerAuth()
@Controller('api/atenciones')
export class RegistrarAtencionClinicaController {
  constructor(
    @Inject(REGISTRAR_ATENCION_CLINICA_USE_CASE)
    private readonly casoDeUso: RegistrarAtencionClinicaUseCase,
  ) {}

  @Post()
  @HttpCode(201)
  @Roles('VETERINARIO')
  @RequiereSede()
  @ApiHeader({ name: 'X-Sede-Id', required: true, description: 'Sede activa del veterinario.' })
  @ApiOperation({
    summary: 'Crea una atención en borrador',
    description:
      'Rol: VETERINARIO; exige `X-Sede-Id`. La atención queda en BORRADOR con la sede activa, el veterinario del token y, si viene de una cita, la cita (una cita solo tiene una atención). La mascota debe estar «Activa». Una EVOLUCION indica `hospitalizacionId`; los demás tipos no. M1 no valida la cita ni la hospitalización contra M2.',
  })
  @ApiResponse({ status: 201, type: AtencionIniciadaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o TIPO_ATENCION_INVALIDO' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'MASCOTA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'MASCOTA_FALLECIDA o CITA_YA_TIENE_ATENCION' })
  iniciar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Body() cuerpo: IniciarAtencionDto,
  ) {
    return this.casoDeUso.iniciar(actor, sedeId, cuerpo);
  }

  @Get()
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Mis borradores',
    description:
      'Rol: VETERINARIO. `estado=BORRADOR` (obligatorio). Devuelve solo los borradores del veterinario autenticado, del más reciente al más antiguo; los de otro colega no aparecen. Los borradores no vencen.',
  })
  @ApiResponse({ status: 200, type: BorradoresRespuestaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  async listar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Query() _consulta: ConsultaDeBorradoresDto,
  ) {
    return { items: await this.casoDeUso.listarBorradores(actor) };
  }

  @Get(':atencionId')
  @Roles('VETERINARIO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Detalle de la atención con sus líneas',
    description:
      'Roles: VETERINARIO, ADMIN_CLINICA (no usa la sede activa). Trae el contenido, el examen físico, los servicios (con el precio congelado si ya está finalizada) y los insumos, y la `version` para editar.',
  })
  @ApiResponse({ status: 200, type: AtencionDetalleDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA' })
  obtener(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
  ) {
    return this.casoDeUso.obtener(actor, atencionId);
  }

  @Put(':atencionId')
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Guarda el borrador',
    description:
      'Rol: VETERINARIO, solo su autor. Reemplaza motivo, anamnesis, diagnósticos, plan, observaciones y examen físico (lo ausente se borra) con control de versión. Una atención finalizada no se edita: se corrige con una adenda.',
  })
  @ApiResponse({ status: 200, type: BorradorGuardadoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE o VERSION_EN_CONFLICTO' })
  guardar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Body() cuerpo: GuardarBorradorDto,
  ) {
    return this.casoDeUso.guardarBorrador(actor, atencionId, cuerpo);
  }

  @Post(':atencionId/finalizar')
  @HttpCode(200)
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Finaliza la atención',
    description:
      'Rol: VETERINARIO, solo su autor. Exige al menos un servicio y las reglas que registren las funciones que la extienden. En UNA transacción congela el precio de cada servicio según el tamaño de la mascota, la deja FINALIZADA (inmutable), actualiza el peso de la ficha con el del examen físico y escribe `ATENCION_FINALIZADA` (pacientes.atencion.finalizada) en el outbox: M2 cierra la cita, M3 cobra y M4 descuenta los insumos.',
  })
  @ApiResponse({ status: 200, type: AtencionFinalizadaRespuestaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA' })
  @ApiResponse({
    status: 409,
    description:
      'ATENCION_NO_EDITABLE, ATENCION_SIN_SERVICIOS, VERSION_EN_CONFLICTO o el error de una regla de finalización',
  })
  finalizar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
    @Body() cuerpo: FinalizarAtencionDto,
  ) {
    return this.casoDeUso.finalizar(actor, atencionId, cuerpo.version);
  }

  @Delete(':atencionId')
  @HttpCode(204)
  @Roles('VETERINARIO')
  @ApiOperation({
    summary: 'Descarta un borrador',
    description:
      'Rol: VETERINARIO, solo su autor. Elimina el borrador con sus líneas, sin enviar ningún aviso. Una atención finalizada no se descarta.',
  })
  @ApiResponse({ status: 204, description: 'Borrador descartado' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o NO_ES_AUTOR' })
  @ApiResponse({ status: 404, description: 'ATENCION_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'ATENCION_NO_EDITABLE' })
  descartar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Param('atencionId', ID_DE_ATENCION) atencionId: string,
  ) {
    return this.casoDeUso.descartar(actor, atencionId);
  }
}
