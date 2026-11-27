// Feature M0-001
// Inicio de sesión único entre las apps (US3): `/auth/autorizar` y `/auth/token`.
import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  AUTORIZAR_APP_USE_CASE,
  type AutorizarAppUseCase,
} from '../../../../../domain/ports/in/identidad/autorizar-app.use-case';
import {
  CANJEAR_CODIGO_USE_CASE,
  type CanjearCodigoUseCase,
} from '../../../../../domain/ports/in/identidad/canjear-codigo.use-case';
import { Publico } from '../../../../auth/decoradores';
import { ENTORNO_IDENTIDAD, type EntornoIdentidad } from '../../../../config/entorno-identidad';
import { leerCookie, NOMBRE_COOKIE_SSO } from './cookie-sesion-navegador';
import { AutorizarQueryDto, CanjearCodigoDto, RespuestaSesionDto } from './identidad.dto';

@ApiTags('Inicio de sesión único')
@Controller('auth')
export class SsoController {
  constructor(
    @Inject(AUTORIZAR_APP_USE_CASE) private readonly autorizarApp: AutorizarAppUseCase,
    @Inject(CANJEAR_CODIGO_USE_CASE) private readonly canjearCodigo: CanjearCodigoUseCase,
    @Inject(ENTORNO_IDENTIDAD) private readonly entorno: EntornoIdentidad,
  ) {}

  @Publico()
  @Get('autorizar')
  @ApiOperation({
    summary: 'Entrega un código de un solo uso a la app que lo pide (302 a volverA?codigo=…)',
  })
  @ApiResponse({ status: 302, description: 'A volverA con el código, o al login de M0 sin sesión' })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS o VOLVER_A_NO_PERMITIDO' })
  async autorizar(
    @Query() consulta: AutorizarQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const resultado = await this.autorizarApp.ejecutar({
      volverA: consulta.volverA,
      sesionNavegadorId: leerCookie(req, NOMBRE_COOKIE_SSO),
    });
    if (resultado.tipo === 'CODIGO') {
      res.redirect(302, resultado.url);
      return;
    }
    const login = new URL(this.entorno.urlLogin);
    login.searchParams.set('volverA', consulta.volverA);
    res.redirect(302, login.toString());
  }

  @Publico()
  @Post('token')
  @HttpCode(200)
  @ApiOperation({ summary: 'Canjea el código de un solo uso por el token de la app' })
  @ApiResponse({ status: 200, type: RespuestaSesionDto })
  @ApiResponse({ status: 400, description: 'CODIGO_AUTORIZACION_INVALIDO' })
  canjear(@Body() cuerpo: CanjearCodigoDto): Promise<RespuestaSesionDto> {
    return this.canjearCodigo.ejecutar(cuerpo.codigo);
  }
}
