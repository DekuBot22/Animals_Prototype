// Feature M3-014
import { Body, Controller, Inject, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  ANULAR_FACTURA,
  type AnularFacturaUseCase,
} from '../../../../../domain/ports/in/facturas/anular-factura.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';
import { AnularFacturaDto } from './anular-factura.dto';

const FACTURA_ID = 'c8f0f4ce-6b0d-4b6a-9f4f-3b1d8f1f2a77';
const ANULADA = {
  notaCreditoId: '5a0c1f64-2b77-4e55-b1a7-0f5d6e3b9c21',
  numero: 'NC-1',
  facturaReemplazo: { facturaId: '9d3e2a10-7c11-4f6a-8a52-3b0e4c7d1f88', numero: 'FE-2' },
};

@ApiTags('Anular factura')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador de seguimiento de la petición.',
})
@Controller('api')
export class AnularFacturaController {
  constructor(@Inject(ANULAR_FACTURA) private readonly anulacion: AnularFacturaUseCase) {}

  @Post('facturas/:facturaId/anulacion')
  @Roles('ADMIN_CLINICA')
  @RequiereSede()
  @ApiParam({ name: 'facturaId', format: 'uuid', example: FACTURA_ID })
  @ApiOperation({
    summary: 'Anula una factura con una nota crédito por el total y, si se pide, la refactura',
    description:
      'Roles permitidos: ADMIN_CLINICA. Requiere la sede activa en X-Sede-Id. Una factura con ' +
      'pagos vigentes requiere devolverlos antes. Una venta de mostrador descarta siempre sus ' +
      'cargos y no se refactura.',
  })
  @ApiHeader({
    name: 'X-Sede-Id',
    required: true,
    description: 'Sede activa; debe estar entre las sedes del usuario.',
  })
  @ApiResponse({ status: 201, content: { 'application/json': { example: ANULADA } } })
  @ApiResponse({
    status: 400,
    description: 'DATOS_INVALIDOS (motivo, observacion, liberarCargos, refacturar o version)',
  })
  @ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
  @ApiResponse({ status: 403, description: 'PROHIBIDO, SEDE_NO_PERMITIDA' })
  @ApiResponse({ status: 404, description: 'FACTURA_NO_ENCONTRADA, TUTOR_NO_ENCONTRADO' })
  @ApiResponse({
    status: 409,
    description:
      'FACTURA_ANULADA, FACTURA_CON_PAGOS, VERSION_EN_CONFLICTO, SIN_RESOLUCION_VIGENTE, ' +
      'DATOS_ADQUIRIENTE_INCOMPLETOS, CONFIGURACION_FISCAL_INCOMPLETA',
  })
  @ApiResponse({ status: 424, description: 'PACIENTES_NO_DISPONIBLE' })
  anular(@Param('facturaId') facturaId: string, @Body() datos: AnularFacturaDto) {
    return this.anulacion.anular(facturaId, datos);
  }
}
