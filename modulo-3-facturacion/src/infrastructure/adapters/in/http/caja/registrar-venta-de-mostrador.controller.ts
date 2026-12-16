// Feature M3-008
import { Body, Controller, Inject, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Allow } from 'class-validator';
import {
  REGISTRAR_VENTA_DE_MOSTRADOR,
  type RegistrarVentaDeMostradorUseCase,
} from '../../../../../domain/ports/in/caja/registrar-venta-de-mostrador.use-case';
import { Roles, RequiereSede } from '../../../../auth/decoradores';

const productoId = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';
class VentaDto {
  @Allow()
  @ApiProperty({
    type: 'array',
    minItems: 1,
    maxItems: 100,
    description:
      'Productos distintos. Cantidad positiva en texto con hasta dos decimales y máximo 99999999.99.',
    items: {
      type: 'object',
      required: ['productoId', 'cantidad'],
      properties: { productoId: { type: 'string', format: 'uuid' }, cantidad: { type: 'string' } },
    },
    example: [{ productoId, cantidad: '2' }],
  })
  items!: unknown;
  @Allow()
  @ApiPropertyOptional({
    type: 'object',
    description:
      'CONSUMIDOR_FINAL por defecto u OTRO con documento y nombre. Correo obligatorio para Otro con facturación electrónica. Dirección y ciudad opcionales.',
    properties: {
      tipo: { type: 'string', enum: ['CONSUMIDOR_FINAL', 'OTRO'] },
      tipoDocumento: { type: 'string' },
      numeroDocumento: { type: 'string' },
      nombre: { type: 'string' },
      email: { type: 'string' },
      direccion: { type: 'string' },
      ciudad: { type: 'string' },
    },
    example: { tipo: 'CONSUMIDOR_FINAL' },
  })
  adquiriente?: unknown;
}

@ApiTags('Caja')
@ApiBearerAuth()
@Controller('api/ventas-mostrador')
export class RegistrarVentaDeMostradorController {
  constructor(
    @Inject(REGISTRAR_VENTA_DE_MOSTRADOR) private readonly venta: RegistrarVentaDeMostradorUseCase,
  ) {}
  @Post()
  @Roles('CAJERO')
  @RequiereSede()
  @ApiOperation({
    summary: 'Registrar venta de mostrador y emitir factura',
    description:
      'Requiere CAJERO y caja abierta en la sede activa. La existencia insuficiente genera una advertencia por producto.',
  })
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'Identificador de la sede activa',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiResponse({
    status: 201,
    description: 'Venta registrada',
    content: {
      'application/json': {
        example: {
          ventaId: 'f5a6b7c8-d9e0-4f1a-9b2c-4d5e6f7a8b9c',
          factura: {
            facturaId: 'a6b7c8d9-e0f1-4a2b-8c3d-5e6f7a8b9c0d',
            numero: 'FE-1',
            total: '202300.00',
            saldo: '202300.00',
          },
          advertencias: [{ productoId, codigo: 'EXISTENCIA_INSUFICIENTE' }],
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS, VENTA_SIN_ITEMS' })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description:
      'CAJA_NO_ABIERTA, PRODUCTO_REQUIERE_RECETA, DATOS_ADQUIRIENTE_INCOMPLETOS, CONFIGURACION_FISCAL_INCOMPLETA, SIN_RESOLUCION_VIGENTE',
  })
  @ApiResponse({ status: 424, description: 'FARMACIA_NO_DISPONIBLE' })
  registrar(@Body() entrada: VentaDto) {
    return this.venta.registrar(entrada);
  }
}
