// Feature M0-004
// «Usuarios y roles»: los usuarios de la clínica del administrador. Solo ADMIN_CLINICA; la clínica
// sale del token, nunca de la ruta. El controller solo traduce HTTP: la lógica está en el caso de uso.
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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UsuarioNoEncontradoError } from '../../../../../domain/errors/usuario-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  GESTIONAR_USUARIOS_Y_ROLES_USE_CASE,
  type GestionarUsuariosYRolesUseCase,
} from '../../../../../domain/ports/in/usuarios/gestionar-usuarios-y-roles.use-case';
import { Roles } from '../../../../auth/decoradores';
import { UsuarioActual } from '../identidad/usuario-actual.decorator';
import {
  CambiarEstadoUsuarioDto,
  ConsultaUsuariosDto,
  ContrasenaTemporalDto,
  CrearUsuarioDto,
  EditarUsuarioDto,
  PaginaUsuariosDto,
  UsuarioCreadoDto,
  UsuarioDto,
} from './usuarios.dto';

/** Un identificador que no es un UUID no puede ser el de ningún usuario. */
const IdDeUsuario = () =>
  Param('usuarioId', new ParseUUIDPipe({ exceptionFactory: () => new UsuarioNoEncontradoError() }));

@ApiTags('Usuarios y roles')
@ApiBearerAuth()
@Roles('ADMIN_CLINICA')
@Controller('admin/usuarios')
export class GestionarUsuariosYRolesController {
  constructor(
    @Inject(GESTIONAR_USUARIOS_Y_ROLES_USE_CASE)
    private readonly gestion: GestionarUsuariosYRolesUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lista los usuarios de la clínica',
    description:
      'Rol: ADMIN_CLINICA. Solo los usuarios de su clínica, por nombre, activos e inactivos. Filtros q (nombre o correo), rol y activo; paginada. Nunca incluye contraseñas.',
  })
  @ApiResponse({ status: 200, type: PaginaUsuariosDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  listar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Query() consulta: ConsultaUsuariosDto,
  ): Promise<PaginaUsuariosDto> {
    return this.gestion.listar(
      actor,
      {
        q: consulta.q,
        rol: consulta.rol,
        activo: consulta.activo === undefined ? undefined : consulta.activo === 'true',
      },
      { pagina: consulta.pagina, tamanoPagina: consulta.tamanoPagina },
    );
  }

  @Post()
  @ApiOperation({
    summary: 'Crea un usuario',
    description:
      'Rol: ADMIN_CLINICA. Nace activo con una contraseña temporal que se muestra una sola vez y debe cambiar al entrar. Exige al menos un rol (nunca SUPERADMIN), al menos una sede activa y, si es veterinario, tarjeta profesional. Cuenta contra el límite de usuarios activos del plan.',
  })
  @ApiResponse({ status: 201, type: UsuarioCreadoDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o TARJETA_PROFESIONAL_REQUERIDA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({
    status: 409,
    description: 'EMAIL_DUPLICADO, SEDE_INACTIVA o LIMITE_PLAN_ALCANZADO',
  })
  crear(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Body() cuerpo: CrearUsuarioDto,
  ): Promise<UsuarioCreadoDto> {
    return this.gestion.crear(actor, cuerpo);
  }

  @Put(':usuarioId')
  @ApiOperation({
    summary: 'Edita nombre, roles, sedes y tarjeta',
    description:
      'Rol: ADMIN_CLINICA. Reemplaza los datos; el correo no cambia. Los cambios de roles y sedes aplican desde la siguiente sesión (máximo 60 minutos). No se puede quitar el rol de administrador al último administrador activo.',
  })
  @ApiResponse({ status: 200, type: UsuarioDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o TARJETA_PROFESIONAL_REQUERIDA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'USUARIO_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description: 'ULTIMO_ADMINISTRADOR, SEDE_INACTIVA o VERSION_EN_CONFLICTO',
  })
  editar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeUsuario() usuarioId: string,
    @Body() cuerpo: EditarUsuarioDto,
  ): Promise<UsuarioDto> {
    return this.gestion.editar(actor, usuarioId, cuerpo);
  }

  @Patch(':usuarioId/estado')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Activa o desactiva un usuario',
    description:
      'Rol: ADMIN_CLINICA. Un usuario nunca se borra: se desactiva y su siguiente inicio de sesión se rechaza. No se desactiva al último administrador activo. Reactivar cuenta contra el límite de usuarios activos del plan.',
  })
  @ApiResponse({ status: 200, type: UsuarioDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'USUARIO_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description:
      'ULTIMO_ADMINISTRADOR, LIMITE_PLAN_ALCANZADO, USUARIO_SIN_SEDES o VERSION_EN_CONFLICTO',
  })
  cambiarEstado(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeUsuario() usuarioId: string,
    @Body() cuerpo: CambiarEstadoUsuarioDto,
  ): Promise<UsuarioDto> {
    return this.gestion.cambiarEstado(actor, usuarioId, cuerpo);
  }

  @Post(':usuarioId/restablecer-contrasena')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Genera una contraseña temporal',
    description:
      'Rol: ADMIN_CLINICA. La contraseña temporal se muestra una sola vez; el usuario debe cambiarla al entrar. Limpia el bloqueo por intentos fallidos.',
  })
  @ApiResponse({ status: 200, type: ContrasenaTemporalDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO (solo ADMIN_CLINICA)' })
  @ApiResponse({ status: 404, description: 'USUARIO_NO_ENCONTRADO' })
  restablecerContrasena(
    @UsuarioActual() actor: UsuarioAutenticado,
    @IdDeUsuario() usuarioId: string,
  ): Promise<ContrasenaTemporalDto> {
    return this.gestion.restablecerContrasena(actor, usuarioId);
  }
}
