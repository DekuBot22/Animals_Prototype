// Feature M3-001
import { applyDecorators, Body, Controller, Get, Inject, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CONFIGURAR_IMPUESTOS_Y_FACTURACION,
  type ConfigurarImpuestosYFacturacionUseCase,
} from '../../../../../domain/ports/in/configuracion/configurar-impuestos-y-facturacion.use-case';
import { Roles } from '../../../../auth/decoradores';
import {
  EJEMPLO_EMISOR,
  GuardarEmisorDto,
  GuardarTarifaDto,
  RegistrarNumeracionDto,
} from './configuracion-fiscal.dto';

const EMISOR = { ...EJEMPLO_EMISOR, version: 1 };
const TARIFA = { categoria: 'GENERAL', porcentaje: '19.00', vigenteDesde: '2026-12-14' };
const RESOLUCION_ID = '865951fa-ef58-4292-a925-f847eda6a405';

function documentar(
  summary: string,
  status: number,
  example: object,
  errores: Record<number, string> = {},
  admiteCajero = false,
) {
  const roles = admiteCajero ? 'ADMIN_CLINICA, CAJERO' : 'ADMIN_CLINICA';
  return applyDecorators(
    ApiOperation({
      summary,
      description: `Roles permitidos: ${roles}. Esta operación se aplica a la clínica del token.`,
    }),
    ApiResponse({ status, content: { 'application/json': { example } } }),
    ApiResponse({ status: 401, description: 'NO_AUTENTICADO' }),
    ApiResponse({ status: 403, description: 'PROHIBIDO' }),
    ...Object.entries(errores).map(([estado, description]) =>
      ApiResponse({ status: Number(estado), description }),
    ),
  );
}

@ApiTags('Impuestos y facturación')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador para seguir la petición.',
})
@Controller('admin')
export class ConfigurarImpuestosYFacturacionController {
  constructor(
    @Inject(CONFIGURAR_IMPUESTOS_Y_FACTURACION)
    private readonly configuracion: ConfigurarImpuestosYFacturacionUseCase,
  ) {}

  @Get('configuracion-fiscal')
  @Roles('ADMIN_CLINICA')
  @documentar('Consulta los datos del emisor', 200, EMISOR, {
    404: 'CONFIGURACION_FISCAL_NO_ENCONTRADA',
  })
  obtenerEmisor() {
    return this.configuracion.obtenerEmisor();
  }

  @Put('configuracion-fiscal')
  @Roles('ADMIN_CLINICA')
  @documentar('Crea o actualiza los datos del emisor', 200, EMISOR, {
    400: 'DATOS_INVALIDOS, NIT_INVALIDO',
    409: 'VERSION_EN_CONFLICTO',
  })
  guardarEmisor(@Body() { version, ...datos }: GuardarEmisorDto) {
    return this.configuracion.guardarEmisor(datos, version);
  }

  @Get('impuestos')
  @Roles('ADMIN_CLINICA', 'CAJERO')
  @documentar('Lista las tarifas vigentes y programadas', 200, { items: [TARIFA] }, {}, true)
  listarTarifas() {
    return this.configuracion.listarTarifas();
  }

  @Post('impuestos')
  @Roles('ADMIN_CLINICA')
  @documentar('Programa una tarifa de impuesto', 201, TARIFA, {
    400: 'DATOS_INVALIDOS, PORCENTAJE_INVALIDO, VIGENCIA_INVALIDA',
  })
  guardarTarifa(@Body() datos: GuardarTarifaDto) {
    return this.configuracion.guardarTarifa(datos);
  }

  @Get('numeraciones')
  @Roles('ADMIN_CLINICA')
  @documentar('Lista las numeraciones y su último número', 200, {
    items: [
      {
        resolucionId: RESOLUCION_ID,
        tipoDocumento: 'FACTURA',
        prefijo: 'FE',
        numeroResolucion: '18764000001',
        fechaResolucion: '2026-12-14',
        rangoDesde: 1,
        rangoHasta: 5000,
        vigenteDesde: '2026-12-14',
        vigenteHasta: '2027-12-14',
        activa: true,
        ultimoNumero: null,
        tieneClaveTecnica: false,
      },
    ],
  })
  listarNumeraciones() {
    return this.configuracion.listarNumeraciones();
  }

  @Post('numeraciones')
  @Roles('ADMIN_CLINICA')
  @documentar(
    'Registra y activa una numeración',
    201,
    { resolucionId: RESOLUCION_ID },
    {
      400: 'DATOS_INVALIDOS, RESOLUCION_INVALIDA',
    },
  )
  registrarNumeracion(@Body() datos: RegistrarNumeracionDto) {
    return this.configuracion.registrarNumeracion(datos);
  }
}
