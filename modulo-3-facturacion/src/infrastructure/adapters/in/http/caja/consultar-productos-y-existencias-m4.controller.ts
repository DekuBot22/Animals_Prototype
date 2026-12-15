// Feature M3-007
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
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
import { IsIn, IsOptional, IsString } from 'class-validator';
import type { ProductoVendible } from '../../../../../domain/model/caja/producto-vendible';
import {
  CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4,
  type ConsultarProductosYExistenciasM4UseCase,
} from '../../../../../domain/ports/in/caja/consultar-productos-y-existencias-m4.use-case';
import { RequiereSede, Roles } from '../../../../auth/decoradores';

class ConsultaProductosDto {
  @ApiProperty({
    minLength: 2,
    maxLength: 100,
    example: 'alimento',
    description: 'Entre dos y 100 caracteres después de recortar espacios.',
  })
  @IsString({ message: 'Escriba el producto que desea buscar.' })
  q!: string;
  @ApiPropertyOptional({ type: Boolean, example: true })
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'Use true o false para filtrar por existencia.' })
  soloConExistencia?: string;
}
const ejemplo: ProductoVendible = {
  productoId: 'a1111111-1111-4111-8111-111111111111',
  codigo: 'ALI-01',
  nombre: 'Alimento para gatos',
  presentacion: 'Bolsa de 1 kg',
  categoria: 'ALIMENTO',
  unidad: 'bolsa',
  requiereReceta: false,
  facturableEnAtencion: false,
  manejaLote: true,
  precioBase: '12500.50',
  categoriaImpuesto: 'GENERAL',
  existenciaSede: '3.00',
  lotes: [
    {
      loteId: 'b1111111-1111-4111-8111-111111111111',
      codigoLote: 'L-01',
      fechaVencimiento: '2028-05-01',
      cantidadDisponible: '3.00',
    },
  ],
};
const description =
  'CAJERO o ADMIN_CLINICA. Requiere la sede activa. Los precios y cantidades se devuelven como texto decimal.';
@ApiTags('Productos de Farmacia')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Sede-Id',
  required: true,
  description: 'Sede activa para consultar existencias.',
})
@ApiHeader({
  name: 'X-Correlacion-Id',
  required: false,
  description: 'Identificador de seguimiento de la consulta.',
})
@ApiResponse({ status: 401, description: 'NO_AUTENTICADO' })
@ApiResponse({ status: 403, description: 'PROHIBIDO o SEDE_NO_PERMITIDA' })
@ApiResponse({ status: 424, description: 'FARMACIA_NO_DISPONIBLE' })
@Roles('CAJERO', 'ADMIN_CLINICA')
@RequiereSede()
@Controller('api/farmacia/productos')
export class ConsultarProductosYExistenciasM4Controller {
  constructor(
    @Inject(CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4)
    private readonly productos: ConsultarProductosYExistenciasM4UseCase,
  ) {}
  @Get()
  @ApiOperation({ summary: 'Busca productos y existencias en la sede', description })
  @ApiResponse({
    status: 200,
    content: {
      'application/json': { example: { items: [ejemplo], pagina: 1, tamanoPagina: 20, total: 1 } },
    },
  })
  @ApiResponse({ status: 400, description: 'DATOS_INVALIDOS' })
  buscar(@Query() { q, soloConExistencia }: ConsultaProductosDto) {
    return this.productos.buscar({
      q,
      soloConExistencia: soloConExistencia === undefined ? undefined : soloConExistencia === 'true',
    });
  }
  @Get(':productoId')
  @ApiOperation({ summary: 'Consulta un producto con los lotes de la sede', description })
  @ApiParam({ name: 'productoId', format: 'uuid', example: ejemplo.productoId })
  @ApiResponse({ status: 200, content: { 'application/json': { example: ejemplo } } })
  @ApiResponse({ status: 404, description: 'PRODUCTO_NO_ENCONTRADO' })
  obtener(@Param('productoId') id: string) {
    return this.productos.obtener(id);
  }
}
