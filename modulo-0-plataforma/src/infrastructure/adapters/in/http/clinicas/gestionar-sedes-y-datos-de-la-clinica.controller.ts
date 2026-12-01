// Feature M0-003
// «Mi clínica y sedes»: datos de la clínica del administrador y sus sedes. Solo ADMIN_CLINICA; la
// clínica sale del token, nunca de la ruta. El controller solo traduce HTTP.
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SedeNoEncontradaError } from '../../../../../domain/errors/sede-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GESTIONAR_SEDES_Y_DATOS_DE_LA_CLINICA_USE_CASE,
  type GestionarSedesYDatosDeLaClinicaUseCase,
} from '../../../../../domain/ports/in/clinicas/gestionar-sedes-y-datos-de-la-clinica.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../identidad/usuario-actual.decorator';
import {
  ActualizarClinicaDto,
  CambiarEstadoSedeDto,
  ClinicaEditableDto,
  CrearSedeDto,
  EditarSedeDto,
  ListaSedesDto,
  SedeDto,
} from './sedes-y-datos-clinica.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna sede. */
const IdDeSede = () =>
  Param('sedeId', new ParseUUIDPipe({ exceptionFactory: () => new SedeNoEncontradaError() }));

@ApiTags('Mi clínica y sedes')
@ApiBearerAuth()
@Roles('ADMIN_CLINICA')
@Controller('admin')
export class GestionarSedesYDatosDeLaClinicaController {
  constructor(
    @Inject(GESTIONAR_SEDES_Y_DATOS_DE_LA_CLINICA_USE_CASE)
    private readonly gestion: GestionarSedesYDatosDeLaClinicaUseCase,
  ) {}

  @Get('clinica')
  @ApiOperation({
    summary: 'Datos editables de la clínica',
    description:
      'Rol: ADMIN_CLINICA. Devuelve la clínica del token, con `version` para guardar. No incluye NIT ni razón social.',
  })
  @ApiResponse({ status: 200, type: ClinicaEditableDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  obtenerClinica(@UsuarioActual() actor: UsuarioAutenticado): Promise<ClinicaEditableDto> {
    return this.gestion.obtenerClinica(actor);
  }

  @Put('clinica')
  @ApiOperation({
    summary: 'Actualiza nombre comercial, contacto y zona horaria',
    description:
      'Rol: ADMIN_CLINICA. Reemplaza los datos editables; el contacto que no llega queda en blanco. La nueva zona horaria rige desde la siguiente sesión. Razón social y NIT solo los cambia el superadministrador (si se envían, 400).',
  })
  @ApiResponse({ status: 200, type: ClinicaEditableDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o ZONA_HORARIA_INVALIDA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  actualizarClinica(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Body() cuerpo: ActualizarClinicaDto,
  ): Promise<ClinicaEditableDto> {
    return this.gestion.actualizarClinica(actor, cuerpo);
  }

  @Get('sedes')
  @ApiOperation({
    summary: 'Lista todas las sedes (activas e inactivas)',
    description: 'Rol: ADMIN_CLINICA. Solo las sedes de su clínica, por nombre.',
  })
  @ApiResponse({ status: 200, type: ListaSedesDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  listarSedes(@UsuarioActual() actor: UsuarioAutenticado): Promise<ListaSedesDto> {
    return this.gestion.listarSedes(actor);
  }

  @Post('sedes')
  @ApiOperation({
    summary: 'Crea una sede',
    description:
      'Rol: ADMIN_CLINICA. Nace activa. El nombre es único en la clínica sin distinguir mayúsculas. Cuenta contra el límite de sedes activas del plan.',
  })
  @ApiResponse({ status: 201, type: SedeDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 409, description: 'SEDE_DUPLICADA o LIMITE_PLAN_ALCANZADO' })
  crearSede(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Body() cuerpo: CrearSedeDto,
  ): Promise<SedeDto> {
    return this.gestion.crearSede(actor, cuerpo);
  }

  @Put('sedes/:sedeId')
  @ApiOperation({
    summary: 'Edita una sede',
    description:
      'Rol: ADMIN_CLINICA. Reemplaza nombre y contacto; el contacto que no llega queda en blanco.',
  })
  @ApiResponse({ status: 200, type: SedeDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'SEDE_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'SEDE_DUPLICADA o VERSION_EN_CONFLICTO' })
  editarSede(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeSede() sedeId: string,
    @Body() cuerpo: EditarSedeDto,
  ): Promise<SedeDto> {
    return this.gestion.editarSede(actor, sedeId, cuerpo);
  }

  @Patch('sedes/:sedeId/estado')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Activa o desactiva una sede',
    description:
      'Rol: ADMIN_CLINICA. Desactivar conserva los datos históricos y no desactiva usuarios, pero se rechaza si algún usuario activo quedaría sin sedes activas o si es la última sede activa. Reactivar cuenta contra el límite del plan.',
  })
  @ApiResponse({ status: 200, type: SedeDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'SEDE_NO_ENCONTRADA' })
  @ApiResponse({
    status: 409,
    description: 'USUARIO_SIN_SEDES, LIMITE_PLAN_ALCANZADO o VERSION_EN_CONFLICTO',
  })
  cambiarEstadoSede(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeSede() sedeId: string,
    @Body() cuerpo: CambiarEstadoSedeDto,
  ): Promise<SedeDto> {
    return this.gestion.cambiarEstadoSede(actor, sedeId, cuerpo);
  }
}
