// Feature M3-011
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
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Allow, IsOptional, IsString } from 'class-validator';
import {
  ABRIR_Y_CERRAR_CAJA,
  type AbrirYCerrarCajaUseCase,
} from '../../../../../domain/ports/in/caja/abrir-y-cerrar-caja.use-case';
import { Roles, RequiereSede } from '../../../../auth/decoradores';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

class AbrirCajaDto {
  @ApiProperty({
    type: String,
    example: '100000.00',
    description: 'Base inicial no negativa con hasta dos decimales.',
  })
  @IsString({ message: 'Indique la base inicial como texto.' })
  baseInicial!: string;
}
class CerrarCajaDto {
  @ApiProperty({ type: String, example: '345000.00' })
  @IsString({ message: 'Indique el efectivo contado como texto.' })
  efectivoContado!: string;
  @ApiProperty({ type: 'integer', minimum: 1, example: 1 })
  @Allow()
  version!: number;
  @ApiPropertyOptional({ maxLength: 500, example: 'Faltante de cinco mil pesos.' })
  @Allow()
  observaciones?: string;
}
class ArqueosDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ format: 'date', description: 'Primer día local de apertura incluido.' })
  @IsOptional()
  @IsString({ message: 'Indique una fecha.' })
  desde?: string;
  @ApiPropertyOptional({ format: 'date', description: 'Último día local de apertura incluido.' })
  @IsOptional()
  @IsString({ message: 'Indique una fecha.' })
  hasta?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsString({ message: 'Indique una sede.' })
  sedeId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsString({ message: 'Indique un cajero.' })
  cajeroId?: string;
}
const id = 'b7955c32-d430-40ec-802c-f5d1ced5f73c';
const apertura = { sesionCajaId: id, abiertaEn: '2026-12-15T08:00:00-05:00' };
const cero = { pagos: '0.00', devoluciones: '0.00', neto: '0.00' };
const totalesPorMedio = {
  EFECTIVO: { pagos: '250000.00', devoluciones: '0.00', neto: '250000.00' },
  TARJETA_DEBITO: cero,
  TARJETA_CREDITO: cero,
  TRANSFERENCIA: cero,
};
const sesion = {
  ...apertura,
  sedeId: '22222222-2222-4222-8222-222222222222',
  cajeroNombre: 'Ana Pérez',
  baseInicial: '100000.00',
  efectivoEsperado: '350000.00',
  totalesPorMedio,
};
const arqueo = {
  efectivoEsperado: sesion.efectivoEsperado,
  efectivoContado: '345000.00',
  diferencia: '-5000.00',
  totalesPorMedio,
};

function operacion(
  summary: string,
  rol: 'CAJERO' | 'ADMIN_CLINICA',
  status: number,
  example: object,
  errores: Record<number, string>,
) {
  return applyDecorators(
    Roles(rol),
    ApiOperation({
      summary,
      description:
        'Rol requerido: ' +
        rol +
        (status === 201 ? '. Requiere sede activa.' : '. No requiere sede activa.'),
    }),
    ApiResponse({ status, content: { 'application/json': { example } } }),
    ApiResponse({ status: 401, description: 'NO_AUTENTICADO' }),
    ApiResponse({
      status: 403,
      description: status === 201 ? 'PROHIBIDO, SEDE_NO_PERMITIDA' : 'PROHIBIDO',
    }),
    ...Object.entries(errores).map(([codigo, description]) =>
      ApiResponse({ status: Number(codigo), description }),
    ),
  );
}

@ApiTags('Caja')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador de seguimiento de la petición.',
})
@Controller('api/cajas/sesiones')
export class AbrirYCerrarCajaController {
  constructor(@Inject(ABRIR_Y_CERRAR_CAJA) private readonly caja: AbrirYCerrarCajaUseCase) {}
  @Post()
  @RequiereSede()
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'Sede activa autorizada para el cajero.',
  })
  @operacion('Abrir caja', 'CAJERO', 201, apertura, {
    400: 'DATOS_INVALIDOS, VALOR_INVALIDO',
    409: 'CAJA_YA_ABIERTA',
  })
  abrir(@Body() datos: AbrirCajaDto) {
    return this.caja.abrir(datos.baseInicial);
  }

  @Get('actual')
  @operacion(
    'Mi caja abierta',
    'CAJERO',
    200,
    {
      ...sesion,
      estado: 'ABIERTA',
      version: 1,
      deDiasAnteriores: false,
      pagos: [
        {
          pagoId: '8c2165e4-0b4e-4cfa-b073-cda249ecbcf8',
          tipo: 'PAGO',
          medio: 'EFECTIVO',
          valor: '250000.00',
        },
      ],
    },
    { 409: 'CAJA_NO_ABIERTA' },
  )
  actual() {
    return this.caja.actual();
  }

  @Post(':sesionCajaId/cierre')
  @HttpCode(200)
  @ApiParam({ name: 'sesionCajaId', format: 'uuid', example: id })
  @operacion('Cerrar mi caja', 'CAJERO', 200, arqueo, {
    400: 'DATOS_INVALIDOS, VALOR_INVALIDO',
    404: 'SESION_CAJA_NO_ENCONTRADA',
    409: 'SESION_CAJA_CERRADA, VERSION_EN_CONFLICTO',
  })
  cerrar(@Param('sesionCajaId') sesionCajaId: string, @Body() datos: CerrarCajaDto) {
    return this.caja.cerrar(sesionCajaId, datos);
  }

  @Get()
  @operacion(
    'Consultar arqueos por día local de apertura, sede y cajero',
    'ADMIN_CLINICA',
    200,
    {
      pagina: 1,
      tamanoPagina: 20,
      total: 1,
      items: [
        {
          ...sesion,
          ...arqueo,
          cajeroId: '44444444-4444-4444-8444-444444444444',
          estado: 'CERRADA',
          version: 2,
          cerradaEn: '2026-12-15T18:00:00-05:00',
          observaciones: null,
        },
      ],
    },
    { 400: 'DATOS_INVALIDOS' },
  )
  listar(@Query() consulta: ArqueosDto) {
    return this.caja.listar(consulta);
  }
}
