// Feature M1-008
// Consulta y respuestas HTTP del proxy de productos de Farmacia. La respuesta trae solo los campos
// de S-M4-01. Los importes y cantidades viajan como texto decimal. El validador global rechaza los
// parámetros que no existen; las reglas de `q` y `categoria` las aplica el caso de uso (DATOS_INVALIDOS).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import {
  CATEGORIAS_BUSCABLES,
  CATEGORIAS_DE_PRODUCTO,
} from '../../../../../domain/model/clinica/producto-disponible';
import { CATEGORIAS_DE_IMPUESTO } from '../../../../../domain/model/catalogos/servicio-clinico';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

export class ConsultaDeProductosDto extends ConsultaPaginadaDto {
  @ApiProperty({ example: 'vacuna', description: 'Texto a buscar; al menos 2 caracteres.' })
  @IsString()
  q!: string;

  @ApiPropertyOptional({ enum: CATEGORIAS_BUSCABLES })
  @IsOptional()
  @IsString()
  categoria?: string;
}

export class LoteDisponibleDto {
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'L-2026-014' }) codigoLote!: string;
  @ApiProperty({ example: '2027-03-31' }) fechaVencimiento!: string;
  @ApiProperty({ example: '12.00', description: 'Puede ser 0 o negativa.' })
  cantidadDisponible!: string;
}

export class ProductoDisponibleDto {
  @ApiProperty() productoId!: string;
  @ApiProperty({ example: 'VAC-RAB-01' }) codigo!: string;
  @ApiProperty({ example: 'Vacuna antirrábica' }) nombre!: string;
  @ApiProperty({ example: 'Frasco 10 dosis' }) presentacion!: string;
  @ApiProperty({ enum: CATEGORIAS_DE_PRODUCTO }) categoria!: string;
  @ApiProperty({ example: 'dosis' }) unidad!: string;
  @ApiProperty() requiereReceta!: boolean;
  @ApiProperty() facturableEnAtencion!: boolean;
  @ApiProperty() manejaLote!: boolean;
  @ApiProperty({ example: '45000.00', description: 'Precio de Farmacia, texto decimal.' })
  precioBase!: string;
  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) categoriaImpuesto!: string;
  @ApiProperty({ example: '24.00', description: 'Existencia de la sede; puede ser negativa.' })
  existenciaSede!: string;
  @ApiProperty({
    type: [LoteDisponibleDto],
    description: 'Lotes de la sede en orden FEFO; los de cantidad 0 o negativa van al final.',
  })
  lotes!: LoteDisponibleDto[];
}

export class ListaDeProductosDto {
  @ApiProperty({ type: [ProductoDisponibleDto] }) items!: ProductoDisponibleDto[];
  @ApiProperty() pagina!: number;
  @ApiProperty() tamanoPagina!: number;
  @ApiPropertyOptional({ description: 'Solo si Farmacia lo informa.' }) total?: number;
}
