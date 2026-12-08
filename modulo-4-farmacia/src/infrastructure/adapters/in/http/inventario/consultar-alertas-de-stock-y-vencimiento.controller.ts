// Feature M4-011
// «Alertas»: las alertas de la sede activa (auxiliar de farmacia y administrador) y los días de aviso
// de vencimiento de la clínica (solo el administrador; no usa la sede activa). La clínica y las sedes
// salen del token. El controller solo traduce HTTP.
import { Body, Controller, Get, HttpCode, Inject, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { UsuarioAutenticado } from '../../../../../domain/model/shared/claims-token';
import {
  CONSULTAR_ALERTAS_DE_STOCK_Y_VENCIMIENTO_USE_CASE,
  type ConsultarAlertasDeStockYVencimientoUseCase,
} from '../../../../../domain/ports/in/inventario/consultar-alertas-de-stock-y-vencimiento.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { SedeActiva } from '../contexto/sede-activa.decorator';
import { UsuarioActual } from '../contexto/usuario-actual.decorator';
import {
  AlertasDto,
  CambiarConfiguracionAlertasDto,
  ConfiguracionAlertasDto,
  ConsultaAlertasDto,
  ResumenDeAlertasDto,
} from './consultar-alertas-de-stock-y-vencimiento.dto';

const CABECERA_SEDE = {
  name: 'X-Sede-Id',
  required: true,
  description: 'Sede activa (debe estar en el token).',
};

@ApiTags('Alertas de stock y vencimiento')
@ApiBearerAuth()
@Controller()
export class ConsultarAlertasDeStockYVencimientoController {
  constructor(
    @Inject(CONSULTAR_ALERTAS_DE_STOCK_Y_VENCIMIENTO_USE_CASE)
    private readonly casoDeUso: ConsultarAlertasDeStockYVencimientoUseCase,
  ) {}

  @Get('api/alertas')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Alertas de la sede',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Se calculan en cada consulta (no se guardan). `STOCK_BAJO`: producto activo con mínimo definido (> 0) cuya existencia disponible (lotes no vencidos, con negativos y SIN-LOTE) es menor que el mínimo. `EXISTENCIA_NEGATIVA`: cualquier lote con saldo < 0, también SIN-LOTE. `POR_VENCER`: lote con saldo > 0 que vence entre hoy y hoy + días de aviso, ambos incluidos (`diasParaVencer`, 0 si vence hoy). `VENCIDO`: lote con saldo > 0 y fecha anterior a hoy. Hoy es el día local de la clínica. Orden: tipo, vencimiento, producto. Filtro opcional `tipo`. Ejemplo: `GET /api/alertas?tipo=POR_VENCER`.',
  })
  @ApiResponse({ status: 200, type: AlertasDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (tipo)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  listar(
    @UsuarioActual() actor: UsuarioAutenticado,
    @SedeActiva() sedeId: string,
    @Query() consulta: ConsultaAlertasDto,
  ) {
    return this.casoDeUso.listar(actor, sedeId, consulta);
  }

  @Get('api/alertas/resumen')
  @Roles('AUX_FARMACIA', 'ADMIN_CLINICA')
  @RequiereSede()
  @ApiHeader(CABECERA_SEDE)
  @ApiOperation({
    summary: 'Conteo de alertas por tipo (indicador del menú)',
    description:
      'Roles: AUX_FARMACIA, ADMIN_CLINICA. Requiere `X-Sede-Id`. Los mismos números que `GET /api/alertas`, agrupados por tipo. Ejemplo: `{ "STOCK_BAJO": 2, "EXISTENCIA_NEGATIVA": 1, "POR_VENCER": 4, "VENCIDO": 0 }`.',
  })
  @ApiResponse({ status: 200, type: ResumenDeAlertasDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
  resumen(@UsuarioActual() actor: UsuarioAutenticado, @SedeActiva() sedeId: string) {
    return this.casoDeUso.resumen(actor, sedeId);
  }

  @Get('admin/configuracion-alertas')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Días de aviso de vencimiento',
    description:
      'Rol: ADMIN_CLINICA (no usa la sede activa). Con cuántos días de anticipación se marca un lote «Por vencer». 60 y versión 0 si la clínica nunca lo ha cambiado.',
  })
  @ApiResponse({ status: 200, type: ConfiguracionAlertasDto })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  obtenerConfiguracion(@UsuarioActual() actor: UsuarioAutenticado) {
    return this.casoDeUso.obtenerConfiguracion(actor);
  }

  @Put('admin/configuracion-alertas')
  @HttpCode(200)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Cambia los días de aviso de vencimiento',
    description:
      'Rol: ADMIN_CLINICA. `diasAvisoVencimiento` es un entero de 1 a 365. Exige la `version` leída si la clínica ya tiene una configuración guardada (sin configuración se acepta sin versión o con 0). Aplica a las alertas desde la siguiente consulta.',
  })
  @ApiResponse({ status: 200, type: ConfiguracionAlertasDto })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS (días fuera de 1 a 365, versión)' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  cambiarConfiguracion(
    @UsuarioActual() actor: UsuarioAutenticado,
    @Body() cuerpo: CambiarConfiguracionAlertasDto,
  ) {
    return this.casoDeUso.cambiarConfiguracion(actor, cuerpo);
  }
}
