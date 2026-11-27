// Feature M0-001
// Inicio de sesión (US1), cambio de contraseña (US4) y cierre de sesión (US3). El controller solo
// traduce HTTP: la lógica está en los casos de uso.
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CAMBIAR_CONTRASENA_USE_CASE,
  type CambiarContrasenaUseCase,
} from '../../../../../domain/ports/in/identidad/cambiar-contrasena.use-case';
import {
  CERRAR_SESION_USE_CASE,
  type CerrarSesionUseCase,
} from '../../../../../domain/ports/in/identidad/cerrar-sesion.use-case';
import {
  CONSULTAR_USUARIO_ACTUAL_USE_CASE,
  type ConsultarUsuarioActualUseCase,
} from '../../../../../domain/ports/in/identidad/consultar-usuario-actual.use-case';
import {
  INICIAR_SESION_USE_CASE,
  type IniciarSesionUseCase,
} from '../../../../../domain/ports/in/identidad/iniciar-sesion.use-case';
import { Publico, Roles } from '../../../../auth/decoradores';
import { ROLES } from '../../../../../domain/model/shared/roles';
import {
  borrarCookieSesion,
  fijarCookieSesion,
  leerCookie,
  NOMBRE_COOKIE_SSO,
} from './cookie-sesion-navegador';
import {
  CambiarContrasenaDto,
  IniciarSesionDto,
  RespuestaSesionDto,
  UsuarioActualDto,
} from './identidad.dto';
import { UsuarioActual } from './usuario-actual.decorator';

@ApiTags('Identidad')
@Controller('auth')
export class IniciarSesionController {
  constructor(
    @Inject(INICIAR_SESION_USE_CASE) private readonly iniciarSesion: IniciarSesionUseCase,
    @Inject(CONSULTAR_USUARIO_ACTUAL_USE_CASE)
    private readonly consultarUsuario: ConsultarUsuarioActualUseCase,
    @Inject(CERRAR_SESION_USE_CASE) private readonly cerrarSesion: CerrarSesionUseCase,
    @Inject(CAMBIAR_CONTRASENA_USE_CASE)
    private readonly cambiarContrasena: CambiarContrasenaUseCase,
  ) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Inicia sesión: token de 60 min y cookie vet_sso (sesión de navegador)',
  })
  @ApiResponse({ status: 200, type: RespuestaSesionDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({
    status: 401,
    description: 'CREDENCIALES_INVALIDAS, USUARIO_BLOQUEADO o USUARIO_INACTIVO',
  })
  @ApiResponse({ status: 403, description: 'CLINICA_SUSPENDIDA' })
  async login(
    @Body() cuerpo: IniciarSesionDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RespuestaSesionDto> {
    const { respuesta, sesionNavegador } = await this.iniciarSesion.ejecutar({
      email: cuerpo.email,
      contrasena: cuerpo.contrasena,
    });
    fijarCookieSesion(res, sesionNavegador.id, sesionNavegador.expiraEn);
    return respuesta;
  }

  @Roles(...ROLES)
  @Get('yo')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Datos del usuario del token' })
  @ApiResponse({ status: 200, type: UsuarioActualDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  yo(@UsuarioActual() actor: UsuarioAutenticado): Promise<UsuarioActualDto> {
    return this.consultarUsuario.ejecutar(actor);
  }

  @Roles(...ROLES)
  @Post('cerrar-sesion')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revoca la sesión de navegador (los tokens ya entregados vencen solos)',
  })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  async cerrar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.cerrarSesion.ejecutar(actor, leerCookie(req, NOMBRE_COOKIE_SSO));
    borrarCookieSesion(res);
  }

  @Roles(...ROLES)
  @Post('cambiar-contrasena')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cambia la contraseña propia' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 400, description: 'CONTRASENA_DEBIL o CONTRASENA_ACTUAL_INCORRECTA' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  async cambiar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Body() cuerpo: CambiarContrasenaDto,
  ): Promise<void> {
    await this.cambiarContrasena.ejecutar(actor, {
      contrasenaActual: cuerpo.contrasenaActual,
      contrasenaNueva: cuerpo.contrasenaNueva,
    });
  }
}
