// Feature M3-002
import { applyDecorators, Body, Controller, Get, Inject, Param, Put, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiBody,
} from '@nestjs/swagger';
import {
  TIPOS_RECARGO,
  type TipoRecargo,
} from '../../../../../domain/model/configuracion/regla-recargo';
import {
  CONFIGURAR_RECARGOS,
  type ConfigurarRecargosUseCase,
} from '../../../../../domain/ports/in/configuracion/configurar-recargos.use-case';
import { Roles } from '../../../../auth/decoradores';
import { GuardarRecargoDto, SimularRecargoDto } from './recargos.dto';

const noche = {
  porcentaje: '30.00',
  activa: true,
  categoriasServicio: ['CONSULTA', 'URGENCIA'],
  horaInicio: '19:00',
  horaFin: '07:00',
};
const festivo = {
  porcentaje: '25.00',
  activa: true,
  categoriasServicio: ['URGENCIA'],
  incluyeDomingos: true,
};
const guardada = { ...noche, tipo: 'NOCTURNO', version: 1 };
function documentar(summary: string, example: object) {
  return applyDecorators(
    ApiOperation({
      summary,
      description: 'Solo ADMIN_CLINICA. Usa la clínica del token y no requiere sede activa.',
    }),
    ApiResponse({ status: 200, content: { 'application/json': { example } } }),
    ApiResponse({ status: 401, description: 'NO_AUTENTICADO' }),
    ApiResponse({ status: 403, description: 'PROHIBIDO' }),
  );
}

@ApiTags('Recargos nocturno y festivo')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador para seguir la petición.',
})
@Controller('admin/recargos')
@Roles('ADMIN_CLINICA')
export class ConfigurarRecargosController {
  constructor(
    @Inject(CONFIGURAR_RECARGOS) private readonly configuracion: ConfigurarRecargosUseCase,
  ) {}
  @Get()
  @documentar('Consulta las reglas configuradas', {
    items: [guardada, { ...festivo, tipo: 'FESTIVO', version: 1 }],
  })
  listar() {
    return this.configuracion.listar();
  }

  @Put(':tipo')
  @ApiParam({ name: 'tipo', enum: TIPOS_RECARGO })
  @ApiBody({
    type: GuardarRecargoDto,
    examples: { NOCTURNO: { value: noche }, FESTIVO: { value: festivo } },
  })
  @documentar('Crea o actualiza una regla de recargo', guardada)
  @ApiResponse({
    status: 400,
    description: 'DATOS_INVALIDOS, RECARGO_INVALIDO, PORCENTAJE_INVALIDO',
  })
  @ApiResponse({ status: 409, description: 'VERSION_EN_CONFLICTO' })
  guardar(@Param('tipo') tipo: TipoRecargo, @Body() { version, ...datos }: GuardarRecargoDto) {
    return this.configuracion.guardar(tipo, datos, version);
  }

  @Get('simulacion')
  @documentar('Simula con las reglas guardadas sin modificar datos', {
    tipo: 'NOCTURNO',
    porcentaje: '30.00',
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  simular(@Query() consulta: SimularRecargoDto) {
    return this.configuracion.simular(consulta.categoriaServicio, new Date(consulta.fechaHora));
  }
}
