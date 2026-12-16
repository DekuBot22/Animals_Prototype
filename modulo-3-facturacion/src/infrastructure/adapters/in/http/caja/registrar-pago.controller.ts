// Feature M3-012
import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common';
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
import { Allow } from 'class-validator';
import { MEDIOS, type SolicitudPago } from '../../../../../domain/model/caja/pago';
import {
  REGISTRAR_PAGO,
  type RegistrarPagoUseCase,
} from '../../../../../domain/ports/in/caja/registrar-pago.use-case';
import { Roles, RequiereSede } from '../../../../auth/decoradores';

class PagoDto implements SolicitudPago {
  @Allow() @ApiProperty({ enum: [...MEDIOS], example: 'EFECTIVO' }) medio!: unknown;
  @Allow()
  @ApiProperty({
    type: String,
    example: '89400.00',
    description: 'Importe positivo hasta el saldo con máximo dos decimales.',
  })
  valor!: unknown;
  @Allow()
  @ApiPropertyOptional({
    type: String,
    maxLength: 100,
    description: 'Obligatoria para tarjeta o transferencia.',
  })
  referencia?: unknown;
  @Allow()
  @ApiPropertyOptional({
    type: String,
    example: '100000.00',
    description: 'Obligatorio en efectivo, al menos el valor del pago.',
  })
  recibido?: unknown;
}
class DevolucionDto {
  @Allow()
  @ApiProperty({ type: String, minLength: 10, maxLength: 500, example: 'Se cobró dos veces' })
  motivo!: unknown;
}
const sede = {
  name: 'X-Sede-Id',
  required: true,
  description: 'Identificador de la sede activa',
  schema: { type: 'string', format: 'uuid' },
};
const pagoId = '1377daca-a1fb-4b20-864b-5daae949efb0';
const facturaId = '2119daca-a1fb-4b20-864b-5daae949efb0';
const ejemplo = { pagoId, saldo: '0.00', estadoPago: 'PAGADA', cambio: '10600.00' };
const contenido = (example: unknown) => ({ 'application/json': { example } });

@ApiBearerAuth()
@ApiTags('Caja')
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@Controller('api')
export class RegistrarPagoController {
  constructor(@Inject(REGISTRAR_PAGO) private readonly pagos: RegistrarPagoUseCase) {}
  @Post('facturas/:facturaId/pagos')
  @Roles('CAJERO')
  @RequiereSede()
  @ApiHeader(sede)
  @ApiParam({ name: 'facturaId', format: 'uuid', example: facturaId })
  @ApiOperation({
    summary: 'Registrar pago',
    description: 'CAJERO con caja abierta en la sede activa.',
  })
  @ApiResponse({
    status: 201,
    description: 'Pago registrado. Cambio nulo salvo en efectivo.',
    content: contenido(ejemplo),
  })
  @ApiResponse({
    status: 400,
    description: 'DATOS_INVALIDOS, VALOR_INVALIDO, EFECTIVO_INSUFICIENTE, REFERENCIA_REQUERIDA',
  })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'FACTURA_NO_ENCONTRADA' })
  @ApiResponse({ status: 409, description: 'CAJA_NO_ABIERTA, FACTURA_ANULADA, PAGO_EXCEDE_SALDO' })
  registrar(@Param('facturaId') id: string, @Body() entrada: PagoDto) {
    return this.pagos.registrar(id, entrada);
  }

  @Get('facturas/:facturaId/pagos')
  @Roles('CAJERO', 'ADMIN_CLINICA')
  @ApiParam({ name: 'facturaId', format: 'uuid', example: facturaId })
  @ApiOperation({
    summary: 'Pagos de una factura',
    description: 'CAJERO o ADMIN_CLINICA, sin sede activa.',
  })
  @ApiResponse({
    status: 200,
    description: 'Movimientos en orden de registro e identificador.',
    content: contenido({
      items: [
        {
          pagoId,
          tipo: 'PAGO',
          medio: 'EFECTIVO',
          valor: '89400.00',
          referencia: null,
          recibido: '100000.00',
          cambio: ejemplo.cambio,
          pagoOriginalId: null,
          motivo: null,
          devuelto: false,
          sedeId: '3109daca-a1fb-4b20-864b-5daae949efb0',
          sesionCajaId: '4109daca-a1fb-4b20-864b-5daae949efb0',
          registradoPor: '5109daca-a1fb-4b20-864b-5daae949efb0',
          registradoEn: '2026-12-15T15:00:00-05:00',
        },
      ],
    }),
  })
  @ApiResponse({ status: 403, description: 'PROHIBIDO' })
  @ApiResponse({ status: 404, description: 'FACTURA_NO_ENCONTRADA' })
  listar(@Param('facturaId') id: string) {
    return this.pagos.listar(id);
  }

  @Post('pagos/:pagoId/devolucion')
  @Roles('CAJERO')
  @RequiereSede()
  @ApiHeader(sede)
  @ApiParam({ name: 'pagoId', format: 'uuid', example: pagoId })
  @ApiOperation({
    summary: 'Devolver pago',
    description: 'CAJERO con caja abierta en la sede activa. Conserva el pago original.',
  })
  @ApiResponse({
    status: 201,
    description: 'Devolución registrada',
    content: contenido({
      devolucionId: '6109daca-a1fb-4b20-864b-5daae949efb0',
      saldo: '89400.00',
      estadoPago: 'PENDIENTE',
    }),
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'PAGO_NO_ENCONTRADO' })
  @ApiResponse({ status: 409, description: 'CAJA_NO_ABIERTA, PAGO_YA_DEVUELTO' })
  devolver(@Param('pagoId') id: string, @Body() entrada: DevolucionDto) {
    return this.pagos.devolver(id, entrada.motivo);
  }
}
