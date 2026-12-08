// Feature M4-012
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ESTADOS_DE_ORDEN,
  type EstadoDeOrden,
} from '../../../../../domain/model/compras/orden-compra';
import { MAXIMO_DE_ITEMS } from '../../../../../domain/model/inventario/entrada-mercancia';
import { ItemDeEntradaDto } from '../inventario/entradas.dto';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

const UUID_EJEMPLO = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b9a';
const VERSION_MAXIMA = 2_147_483_647;
const aMinusculas = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.toLowerCase() : value;

export class SugerenciaOrdenDto {
  @ApiProperty({ format: 'uuid', example: UUID_EJEMPLO })
  @IsUUID()
  @Transform(aMinusculas)
  proveedorId!: string;

  @ApiProperty({ format: 'uuid', description: 'Sede del token', example: UUID_EJEMPLO })
  @IsUUID()
  @Transform(aMinusculas)
  sedeId!: string;
}

class ItemDeOrdenDto {
  @ApiProperty({ format: 'uuid', example: UUID_EJEMPLO })
  @IsUUID()
  productoId!: string;

  @ApiProperty({ example: '100.00', description: 'Cantidad positiva en texto decimal.' })
  @IsString()
  cantidad!: string;

  @ApiPropertyOptional({
    example: '850.00',
    description: 'Costo unitario estimado en texto decimal.',
  })
  @IsOptional()
  @IsString()
  costoEstimado?: string;
}

export class BorradorOrdenDto extends SugerenciaOrdenDto {
  @ApiProperty({ example: 'Carrera 7 # 45-18, Bogotá' })
  @IsString()
  @Matches(/\S/)
  direccionEntrega!: string;

  @ApiPropertyOptional({ example: 'Entregar en farmacia.' })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiProperty({ type: [ItemDeOrdenDto] })
  @IsArray()
  @ArrayMaxSize(MAXIMO_DE_ITEMS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ItemDeOrdenDto)
  items!: ItemDeOrdenDto[];
}

export class VersionOrdenDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(VERSION_MAXIMA)
  version!: number;
}

export class EditarOrdenDto extends BorradorOrdenDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(VERSION_MAXIMA)
  version!: number;
}

export class EnviarOrdenDto extends VersionOrdenDto {
  @ApiPropertyOptional({
    example: true,
    description: 'Reintenta el correo pendiente de una orden numerada.',
  })
  @IsOptional()
  @IsBoolean()
  reenviar?: boolean;
}

export class CancelarOrdenDto extends VersionOrdenDto {
  @ApiProperty({ example: 'Se reemplazó el pedido por otro.' })
  @IsString()
  @Matches(/\S/)
  motivo!: string;
}

export class RecibirOrdenDto {
  @ApiProperty({ example: 'FV-10234' })
  @Allow()
  documentoProveedor!: unknown;

  @ApiProperty({
    type: [ItemDeEntradaDto],
    description: 'Mismos campos que los ítems de una entrada de mercancía.',
  })
  @Allow()
  items!: unknown;
}

export class ConsultaOrdenesDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ enum: ESTADOS_DE_ORDEN })
  @IsOptional()
  @IsIn(ESTADOS_DE_ORDEN)
  estado?: EstadoDeOrden;

  @ApiPropertyOptional({ format: 'uuid', example: UUID_EJEMPLO })
  @IsOptional()
  @IsUUID()
  @Transform(aMinusculas)
  proveedorId?: string;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Día local de creación (incluido).' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  desde?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Día local de creación (incluido).' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  hasta?: string;
}

class ProductoSugeridoDto {
  @ApiProperty({ format: 'uuid' }) productoId!: string;
  @ApiProperty({ example: 'Gasas estériles' }) nombre!: string;
  @ApiProperty({ example: '-5.00' }) existencia!: string;
  @ApiProperty({ example: '10.00' }) stockMinimo!: string;
  @ApiProperty({ example: '25.00' }) cantidadSugerida!: string;
}

export class SugerenciasDeCompraDto {
  @ApiProperty({ type: [ProductoSugeridoDto] }) items!: ProductoSugeridoDto[];
}

export class BorradorCreadoDto {
  @ApiProperty({ format: 'uuid' }) ordenId!: string;
  @ApiProperty({ enum: ['BORRADOR'] }) estado!: 'BORRADOR';
  @ApiProperty({ example: 1 }) version!: number;
}

export class EnvioDeOrdenDto {
  @ApiProperty({ example: 'OC-000001' }) numero!: string;
  @ApiProperty({ enum: ESTADOS_DE_ORDEN, example: 'ENVIADA' }) estado!: EstadoDeOrden;
  @ApiProperty({ example: false }) correoPendiente!: boolean;
}

class ItemDeOrdenVistaDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) productoId!: string;
  @ApiProperty({ example: 'Gasas estériles' }) productoNombre!: string;
  @ApiProperty({ example: false }) manejaLote!: boolean;
  @ApiProperty({ example: '100.00' }) cantidad!: string;
  @ApiProperty({ example: '850.00', type: String, nullable: true }) costoEstimado!: string | null;
  @ApiProperty({ example: '20.00' }) cantidadRecibida!: string;
}

export class OrdenDeCompraDto {
  @ApiProperty({ format: 'uuid' }) ordenId!: string;
  @ApiProperty({ format: 'uuid' }) sedeId!: string;
  @ApiProperty({ format: 'uuid' }) proveedorId!: string;
  @ApiProperty({ example: 'Distribuidora Veterinaria' }) proveedor!: string;
  @ApiProperty({ example: 'OC-000001', type: String, nullable: true }) numero!: string | null;
  @ApiProperty({ enum: ESTADOS_DE_ORDEN }) estado!: EstadoDeOrden;
  @ApiProperty({ example: 'Carrera 7 # 45-18, Bogotá' }) direccionEntrega!: string;
  @ApiProperty({ type: String, nullable: true }) observaciones!: string | null;
  @ApiProperty({ type: String, nullable: true }) motivoCancelacion!: string | null;
  @ApiProperty({ example: false }) correoPendiente!: boolean;
  @ApiProperty({ example: 3 }) version!: number;
  @ApiProperty({ example: '2026-12-04T10:30:00-05:00' }) creadaEn!: string;
  @ApiProperty({ type: String, nullable: true }) enviadaEn!: string | null;
  @ApiProperty({ type: [ItemDeOrdenVistaDto] }) items!: ItemDeOrdenVistaDto[];
}

export class PaginaDeOrdenesDto {
  @ApiProperty({ type: [OrdenDeCompraDto] }) items!: OrdenDeCompraDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}

class AdvertenciaDeRecepcionDto {
  @ApiProperty({ example: 'CANTIDAD_SUPERA_PEDIDO' }) codigo!: string;
  @ApiProperty({ format: 'uuid' }) productoId!: string;
  @ApiProperty({ example: 'La cantidad recibida de Gasas supera la cantidad pedida.' })
  mensaje!: string;
}

export class RecepcionDeOrdenDto {
  @ApiProperty({ format: 'uuid' }) entradaId!: string;
  @ApiProperty({ enum: ['RECIBIDA_PARCIAL', 'RECIBIDA'] }) estadoOrden!: EstadoDeOrden;
  @ApiProperty({ type: [AdvertenciaDeRecepcionDto] }) advertencias!: AdvertenciaDeRecepcionDto[];
}
