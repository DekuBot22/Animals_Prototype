// Feature M0-002
// Clínicas suscritas: registrar (US1), listar, ver el detalle, suspender o reactivar y cambiar el
// plan (US2). Solo el superadministrador. El controller solo traduce HTTP: la lógica está en los
// casos de uso.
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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ClinicaNoEncontradaError } from '../../../../../domain/errors/clinica-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_CLINICAS_USE_CASE,
  type ConsultarClinicasUseCase,
} from '../../../../../domain/ports/in/clinicas/consultar-clinicas.use-case';
import {
  GESTIONAR_SUSCRIPCION_USE_CASE,
  type GestionarSuscripcionUseCase,
} from '../../../../../domain/ports/in/clinicas/gestionar-suscripcion.use-case';
import {
  REGISTRAR_CLINICA_Y_SUSCRIPCION_USE_CASE,
  type RegistrarClinicaYSuscripcionUseCase,
} from '../../../../../domain/ports/in/clinicas/registrar-clinica-y-suscripcion.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../identidad/usuario-actual.decorator';
import {
  CambiarEstadoDto,
  CambiarPlanDto,
  ClinicaDto,
  ClinicaRegistradaDto,
  ConsultaClinicasDto,
  PaginaClinicasDto,
  RegistrarClinicaDto,
} from './clinicas.dto';

/** Un identificador que no es un UUID no puede ser el de ninguna clínica. */
const IdDeClinica = () =>
  Param('clinicaId', new ParseUUIDPipe({ exceptionFactory: () => new ClinicaNoEncontradaError() }));

@ApiTags('Clínicas suscritas')
@ApiBearerAuth()
@Roles('SUPERADMIN')
@Controller('admin/clinicas')
export class RegistrarClinicaYSuscripcionController {
  constructor(
    @Inject(REGISTRAR_CLINICA_Y_SUSCRIPCION_USE_CASE)
    private readonly registrar: RegistrarClinicaYSuscripcionUseCase,
    @Inject(CONSULTAR_CLINICAS_USE_CASE) private readonly consultar: ConsultarClinicasUseCase,
    @Inject(GESTIONAR_SUSCRIPCION_USE_CASE)
    private readonly suscripcion: GestionarSuscripcionUseCase,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registra clínica, primera sede y administrador',
    description:
      'Rol: SUPERADMIN. Crea todo o nada. La contraseña temporal del administrador se entrega una sola vez.',
  })
  @ApiResponse({ status: 201, type: ClinicaRegistradaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o ZONA_HORARIA_INVALIDA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo SUPERADMIN)' })
  @ApiResponse({ status: 409, description: 'NIT_DUPLICADO o EMAIL_DUPLICADO' })
  registrarClinica(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Body() cuerpo: RegistrarClinicaDto,
  ): Promise<ClinicaRegistradaDto> {
    return this.registrar.ejecutar(actor, cuerpo);
  }

  @Get()
  @ApiOperation({
    summary: 'Lista clínicas',
    description: 'Rol: SUPERADMIN. Filtros q (nombre, razón social o NIT) y estado; paginada.',
  })
  @ApiResponse({ status: 200, type: PaginaClinicasDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo SUPERADMIN)' })
  listar(@Query() consulta: ConsultaClinicasDto): Promise<PaginaClinicasDto> {
    return this.consultar.listar(consulta);
  }

  @Get(':clinicaId')
  @ApiOperation({
    summary: 'Detalle de una clínica',
    description:
      'Rol: SUPERADMIN. Incluye `version`, que se envía al suspender, reactivar o cambiar el plan.',
  })
  @ApiResponse({ status: 200, type: ClinicaDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo SUPERADMIN)' })
  @ApiResponse({ status: 404, description: 'CLINICA_NO_ENCONTRADA' })
  detalle(@IdDeClinica() clinicaId: string): Promise<ClinicaDto> {
    return this.consultar.detalle(clinicaId);
  }

  @Patch(':clinicaId/estado')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Suspende o reactiva una clínica',
    description:
      'Rol: SUPERADMIN. Suspender exige `motivo`. Sus usuarios dejan de iniciar sesión; las sesiones vigentes siguen hasta vencer y los datos se conservan.',
  })
  @ApiResponse({ status: 200, type: ClinicaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo SUPERADMIN)' })
  @ApiResponse({ status: 404, description: 'CLINICA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  cambiarEstado(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeClinica() clinicaId: string,
    @Body() cuerpo: CambiarEstadoDto,
  ): Promise<ClinicaDto> {
    return this.suscripcion.cambiarEstado(actor, clinicaId, cuerpo);
  }

  @Patch(':clinicaId/plan')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cambia el plan de una clínica',
    description:
      'Rol: SUPERADMIN. Básico: 2 sedes activas y 10 usuarios activos; Pro: 10 y 50. Se rechaza si la clínica supera los límites del plan nuevo.',
  })
  @ApiResponse({ status: 200, type: ClinicaDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo SUPERADMIN)' })
  @ApiResponse({ status: 404, description: 'CLINICA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'LIMITE_PLAN_ALCANZADO o VERSION_EN_CONFLICTO' })
  cambiarPlan(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeClinica() clinicaId: string,
    @Body() cuerpo: CambiarPlanDto,
  ): Promise<ClinicaDto> {
    return this.suscripcion.cambiarPlan(actor, clinicaId, cuerpo);
  }
}
