// Feature M3-010
import {
  applyDecorators,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  FACTURAR_CUENTA,
  type FacturarCuentaUseCase,
} from '../../../../../domain/ports/in/facturas/facturar-cuenta.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import {
  ConsultaCuentasDto,
  ConsultaFacturasDto,
  DescartarCargoDto,
  EmitirFacturaDto,
} from './facturar-cuenta.dto';

const TUTOR_ID = '69f36280-ace6-4287-a115-4104d8a03712';
const CARGO_ID = '0d5c1b96-72a4-4f2f-9d3a-7d8a5b0a8e11';
const FACTURA_ID = 'c8f0f4ce-6b0d-4b6a-9f4f-3b1d8f1f2a77';
const TOTALES = {
  subtotal: '78000.00',
  totalRecargos: '0.00',
  totalImpuestos: '11400.00',
  total: '89400.00',
};
const EMITIDA = {
  facturaId: FACTURA_ID,
  numero: 'FE-1',
  ...TOTALES,
  saldo: '89400.00',
  estadoDian: 'NO_APLICA',
};
const RESUMEN_CUENTA = {
  tutorId: TUTOR_ID,
  tutorNombre: 'Ana Gómez',
  tutorDocumento: 'CC 0010823',
  cargosPendientes: 2,
  totalEstimado: '89400.00',
  hospitalizacionEnCurso: false,
};
const DETALLE_CUENTA = {
  tutor: {
    tutorId: TUTOR_ID,
    nombre: 'Ana Gómez',
    tipoDocumento: 'CC',
    numeroDocumento: '0010823',
  },
  grupos: [
    {
      mascota: { mascotaId: '3c3c0a2c-9b6a-4f0c-8d3e-5f1a2b7c9d10', nombre: 'Luna' },
      origen: 'ATENCION',
      origenId: '7a1d5b2e-0c44-4e0e-8c69-1b8f7a0f3d55',
      hospitalizacionId: null,
      liquidada: true,
      cargos: [
        {
          cargoId: CARGO_ID,
          tipo: 'SERVICIO',
          descripcion: 'Consulta general',
          cantidad: '1.00',
          precioUnitario: '60000.00',
          recargoTipo: null,
          recargoValor: null,
          categoriaImpuesto: 'GENERAL',
          porcentajeImpuesto: '19.00',
          baseEstimada: '60000.00',
          impuestoEstimado: '11400.00',
          totalEstimado: '71400.00',
          fechaServicio: '2026-12-01T15:30:00-05:00',
        },
      ],
    },
  ],
  totales: TOTALES,
};
const RESUMEN_FACTURA = {
  facturaId: FACTURA_ID,
  numero: 'FE-1',
  emitidaEn: '2026-12-31T09:15:00-05:00',
  adquirienteNombre: 'Ana Gómez',
  adquirienteNumeroDocumento: '0010823',
  total: '89400.00',
  saldo: '89400.00',
  estado: 'EMITIDA',
  estadoPago: 'PENDIENTE',
  estadoDian: 'NO_APLICA',
};
const DETALLE_FACTURA = {
  ...RESUMEN_FACTURA,
  sedeId: '22222222-2222-4222-8222-222222222222',
  emisor: {
    razonSocial: 'Patitas SAS',
    nit: '800197268',
    digitoVerificacion: '4',
    direccion: 'Calle 1 # 2-30',
    ciudad: 'Bogotá',
    telefono: '6015550100',
    email: 'facturacion@patitas.example',
  },
  adquiriente: {
    tipo: 'TUTOR',
    tutorId: TUTOR_ID,
    nombre: 'Ana Gómez',
    tipoDocumento: 'CC',
    numeroDocumento: '0010823',
    email: 'ana@example.test',
    direccion: 'Calle 20 # 10-40',
    ciudad: 'Bogotá',
  },
  lineas: [
    {
      cargoId: CARGO_ID,
      descripcion: 'Consulta general',
      cantidad: '1.00',
      precioUnitario: '60000.00',
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
      baseGravable: '60000.00',
      categoriaImpuesto: 'GENERAL',
      porcentajeImpuesto: '19.00',
      valorImpuesto: '11400.00',
      totalLinea: '71400.00',
    },
  ],
  ...TOTALES,
  cufe: null,
  pagos: [],
  version: 1,
};
const DESCARTADO = {
  cargoId: CARGO_ID,
  estado: 'DESCARTADO',
  motivoDescarte: 'Cortesía de la clínica.',
  descartadoPor: '44444444-4444-4444-8444-444444444444',
};

function documentar(
  summary: string,
  status: number,
  example: object,
  opciones: { roles?: string; sede?: boolean; errores?: Record<number, string> } = {},
) {
  const { roles = 'CAJERO, ADMIN_CLINICA', sede = false, errores = {} } = opciones;
  return applyDecorators(
    ApiOperation({
      summary,
      description:
        `Roles permitidos: ${roles}. ` +
        (sede ? 'Requiere la sede activa en X-Sede-Id.' : 'No requiere sede activa.'),
    }),
    ...(sede
      ? [
          ApiHeader({
            name: 'X-Sede-Id',
            required: true,
            description: 'Sede activa; debe estar entre las sedes del usuario.',
          }),
        ]
      : []),
    ApiResponse({ status, content: { 'application/json': { example } } }),
    ApiResponse({ status: 401, description: 'NO_AUTENTICADO' }),
    ApiResponse({
      status: 403,
      description: sede ? 'PROHIBIDO, SEDE_NO_PERMITIDA' : 'PROHIBIDO',
    }),
    ...Object.entries(errores).map(([estado, description]) =>
      ApiResponse({ status: Number(estado), description }),
    ),
  );
}

@ApiTags('Facturar cuenta')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador de seguimiento de la petición.',
})
@Roles('CAJERO', 'ADMIN_CLINICA')
@Controller('api')
export class FacturarCuentaController {
  constructor(@Inject(FACTURAR_CUENTA) private readonly facturar: FacturarCuentaUseCase) {}

  @Get('cuentas')
  @RequiereSede()
  @documentar(
    'Lista las cuentas con cargos pendientes de la sede',
    200,
    { items: [RESUMEN_CUENTA], pagina: 1, tamanoPagina: 20, total: 1 },
    {
      sede: true,
      errores: { 400: 'DATOS_INVALIDOS', 409: 'CONFIGURACION_FISCAL_INCOMPLETA' },
    },
  )
  listarCuentas(@Query() consulta: ConsultaCuentasDto) {
    return this.facturar.listarCuentas(consulta);
  }

  @Get('cuentas/:tutorId')
  @RequiereSede()
  @ApiParam({ name: 'tutorId', format: 'uuid', example: TUTOR_ID })
  @documentar('Cargos pendientes del tutor con impuestos estimados', 200, DETALLE_CUENTA, {
    sede: true,
    errores: { 404: 'TUTOR_NO_ENCONTRADO', 409: 'CONFIGURACION_FISCAL_INCOMPLETA' },
  })
  obtenerCuenta(@Param('tutorId') tutorId: string) {
    return this.facturar.obtenerCuenta(tutorId);
  }

  @Post('facturas')
  @RequiereSede()
  @documentar('Emite la factura de los cargos elegidos', 201, EMITIDA, {
    sede: true,
    errores: {
      400: 'DATOS_INVALIDOS',
      404: 'TUTOR_NO_ENCONTRADO, CARGO_NO_ENCONTRADO',
      409:
        'CUENTA_SIN_CARGOS, CARGO_NO_PENDIENTE, CARGOS_DE_OTRO_TUTOR, HOSPITALIZACION_EN_CURSO, ' +
        'DATOS_ADQUIRIENTE_INCOMPLETOS, CONFIGURACION_FISCAL_INCOMPLETA, SIN_RESOLUCION_VIGENTE',
      424: 'PACIENTES_NO_DISPONIBLE',
    },
  })
  emitir(@Body() datos: EmitirFacturaDto) {
    return this.facturar.emitir(datos);
  }

  @Get('facturas')
  @documentar(
    'Busca facturas',
    200,
    { items: [RESUMEN_FACTURA], pagina: 1, tamanoPagina: 20, total: 1 },
    { errores: { 400: 'DATOS_INVALIDOS' } },
  )
  listarFacturas(@Query() consulta: ConsultaFacturasDto) {
    return this.facturar.listarFacturas(consulta);
  }

  @Get('facturas/:facturaId')
  @ApiParam({ name: 'facturaId', format: 'uuid', example: FACTURA_ID })
  @documentar('Factura para ver e imprimir', 200, DETALLE_FACTURA, {
    errores: { 404: 'FACTURA_NO_ENCONTRADA' },
  })
  obtenerFactura(@Param('facturaId') facturaId: string) {
    return this.facturar.obtenerFactura(facturaId);
  }

  @Post('cargos/:cargoId/descarte')
  @Roles('ADMIN_CLINICA')
  @HttpCode(200)
  @ApiParam({ name: 'cargoId', format: 'uuid', example: CARGO_ID })
  @documentar('Descarta un cargo pendiente', 200, DESCARTADO, {
    roles: 'ADMIN_CLINICA',
    errores: { 400: 'DATOS_INVALIDOS', 404: 'CARGO_NO_ENCONTRADO', 409: 'CARGO_NO_PENDIENTE' },
  })
  descartar(@Param('cargoId') cargoId: string, @Body() datos: DescartarCargoDto) {
    return this.facturar.descartarCargo(cargoId, datos.motivo);
  }
}
