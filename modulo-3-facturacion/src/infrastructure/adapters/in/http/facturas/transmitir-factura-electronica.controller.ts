// Feature M3-013
import { Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { ESTADOS_TRANSMISION } from '../../../../../domain/model/facturas/transmision';
import {
  TRANSMITIR_FACTURA_ELECTRONICA,
  type TransmitirFacturaElectronicaUseCase,
} from '../../../../../domain/ports/in/facturas/transmitir-factura-electronica.use-case';
import { Roles } from '../../../../auth/decoradores';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

class ConsultaTransmisionesDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ enum: [...ESTADOS_TRANSMISION] })
  @IsOptional()
  @IsString({ message: 'Seleccione un estado.' })
  estado?: string;
  @ApiPropertyOptional({ format: 'date', example: '2026-12-01' })
  @IsOptional()
  @IsString({ message: 'Ingrese la fecha inicial.' })
  desde?: string;
  @ApiPropertyOptional({ format: 'date', example: '2026-12-31' })
  @IsOptional()
  @IsString({ message: 'Ingrese la fecha final.' })
  hasta?: string;
}
const facturaId = 'c8f0f4ce-6b0d-4b6a-9f4f-3b1d8f1f2a77';
const transmisionId = '0d5c1b96-72a4-4f2f-9d3a-7d8a5b0a8e11';
const estado = {
  estado: 'ACEPTADA',
  intentos: 0,
  proximoIntentoEn: null,
  mensajes: ['Documento aceptado'],
};
const detalle = {
  ...estado,
  cufe: '8bb918b19ba22a694f1da11c643b5e9de39adf60311cf179179e9b33381030bcd4c3c3f156c506ed5908f9276f5bd9b4',
};
const item = {
  ...estado,
  transmisionId,
  tipoDocumento: 'FACTURA',
  documentoId: facturaId,
  numero: 'FE-1',
  creadaEn: '2026-12-15T10:20:20-05:00',
  aceptadaEn: '2026-12-15T10:21:00-05:00',
};
@ApiTags('Transmisiones electrónicas')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador de seguimiento.',
})
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 403, description: 'PROHIBIDO' })
@Controller('api')
export class TransmitirFacturaElectronicaController {
  constructor(
    @Inject(TRANSMITIR_FACTURA_ELECTRONICA)
    private readonly servicio: TransmitirFacturaElectronicaUseCase,
  ) {}
  @Get('facturas/:facturaId/transmision')
  @Roles('CAJERO', 'ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Consulta el estado DIAN',
    description: 'CAJERO y ADMIN_CLINICA, sin sede activa. Sin transmisión se devuelve NO_APLICA.',
  })
  @ApiParam({ name: 'facturaId', format: 'uuid', example: facturaId })
  @ApiResponse({ status: 200, content: { 'application/json': { example: detalle } } })
  @ApiResponse({ status: 404, description: 'FACTURA_NO_ENCONTRADA' })
  consultar(@Param('facturaId') id: string) {
    return this.servicio.consultar(id);
  }

  @Post('transmisiones/:transmisionId/reintentar')
  @HttpCode(202)
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Reintenta una transmisión fallida',
    description: 'ADMIN_CLINICA, sin sede activa.',
  })
  @ApiParam({ name: 'transmisionId', format: 'uuid', example: transmisionId })
  @ApiResponse({ status: 202, description: 'Transmisión pendiente, sin cuerpo de respuesta.' })
  @ApiResponse({ status: 409, description: 'TRANSMISION_NO_PERMITIDA' })
  reintentar(@Param('transmisionId') id: string) {
    return this.servicio.reintentar(id);
  }

  @Get('transmisiones')
  @Roles('ADMIN_CLINICA')
  @ApiOperation({
    summary: 'Lista las transmisiones',
    description:
      'ADMIN_CLINICA, sin sede activa. Las fechas de creación son días locales inclusivos.',
  })
  @ApiResponse({
    status: 200,
    content: {
      'application/json': { example: { items: [item], pagina: 1, tamanoPagina: 20, total: 1 } },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  listar(@Query() consulta: ConsultaTransmisionesDto) {
    return this.servicio.listar(consulta);
  }
}
