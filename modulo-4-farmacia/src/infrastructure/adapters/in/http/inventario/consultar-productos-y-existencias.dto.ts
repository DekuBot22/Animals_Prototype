// Feature M4-006
// Consulta y respuestas HTTP del servicio S-M4-01 (también documentan Swagger). Las reglas son del
// dominio; aquí solo se acepta la forma. El precio y las cantidades viajan como texto decimal.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CATEGORIAS, CATEGORIAS_DE_IMPUESTO } from '../../../../../domain/model/catalogo/producto';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

export class ConsultaProductosYExistenciasDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ example: 'amox', description: 'Código, nombre o presentación.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: CATEGORIAS })
  @IsOptional()
  @IsString()
  categoria?: string;

  @ApiPropertyOptional({
    example: 'false',
    default: 'false',
    description: 'true: solo los productos con existencia disponible mayor que 0 en la sede.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  soloConExistencia?: string;
}

export class LoteDeProductoDto {
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0925' }) codigoLote!: string;
  @ApiProperty({ example: '2027-09-30' }) fechaVencimiento!: string;
  @ApiProperty({ example: '80.00', description: 'Puede ser 0 o negativa.' })
  cantidadDisponible!: string;
}

export class ProductoConExistenciaDto {
  @ApiProperty() productoId!: string;
  @ApiProperty({ example: 'AMX-250' }) codigo!: string;
  @ApiProperty({ example: 'Amoxicilina 250 mg' }) nombre!: string;
  @ApiProperty({ example: 'Caja x 20 tabletas' }) presentacion!: string;
  @ApiProperty({ enum: CATEGORIAS }) categoria!: string;
  @ApiProperty({ example: 'TABLETA' }) unidad!: string;
  @ApiProperty() requiereReceta!: boolean;
  @ApiProperty() facturableEnAtencion!: boolean;
  @ApiProperty() manejaLote!: boolean;
  @ApiProperty({ example: '1500.50', description: 'Texto decimal con 2 decimales.' })
  precioBase!: string;
  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) categoriaImpuesto!: string;
  @ApiProperty({
    example: '80.00',
    description: 'Suma de los lotes no vencidos de la sede; puede ser negativa.',
  })
  existenciaSede!: string;
  @ApiProperty({
    type: [LoteDeProductoDto],
    description:
      'Lotes no vencidos de la sede en orden FEFO; los de cantidad 0 o negativa, al final. Nunca incluye vencidos.',
  })
  lotes!: LoteDeProductoDto[];
}

export class PaginaProductosConExistenciaDto {
  @ApiProperty({ type: [ProductoConExistenciaDto] }) items!: ProductoConExistenciaDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}
