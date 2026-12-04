// Feature M4-002
// Cuerpos, consultas y respuestas HTTP de «Productos» (también documentan Swagger). El validador
// global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa lo mínimo; las
// reglas (códigos, enumeraciones, precio, lote por categoría) son del dominio. El precio y el stock
// mínimo viajan como texto decimal (`"1200.00"`), nunca como número.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CATEGORIAS,
  CATEGORIAS_DE_IMPUESTO,
  UNIDADES,
} from '../../../../../domain/model/catalogo/producto';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

export class ConsultaProductosDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({
    description: 'Código, nombre o presentación (sin distinguir mayúsculas).',
    example: 'amoxicilina',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: CATEGORIAS })
  @IsOptional()
  @IsString()
  categoria?: string;

  @ApiPropertyOptional({ description: 'Por defecto `false`: solo los activos.' })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: 'Debe ser true o false' })
  incluirArchivados?: boolean;
}

/** Los mismos campos al crear (más `codigo`) y al editar (más `version`). */
export class EditarProductoDto {
  @ApiProperty({ example: 'Amoxicilina 250 mg' }) @Allow() nombre!: unknown;
  @ApiProperty({ example: 'Caja x 20 tabletas' }) @Allow() presentacion!: unknown;
  @ApiProperty({ enum: CATEGORIAS }) @Allow() categoria!: unknown;
  @ApiProperty({ enum: UNIDADES }) @Allow() unidad!: unknown;

  @ApiPropertyOptional({
    description: 'Ausente: el medicamento requiere receta por defecto; en una edición se conserva.',
  })
  @Allow()
  requiereReceta?: unknown;

  @ApiProperty({ description: 'Falso: va incluido en el precio del servicio.' })
  @Allow()
  facturableEnAtencion!: unknown;

  @ApiPropertyOptional({
    description:
      'Medicamento y vacuna siempre manejan lote. Ausente: lo impone la categoría; en una edición se conserva.',
  })
  @Allow()
  manejaLote?: unknown;

  @ApiProperty({ example: '1200.00', description: 'Texto decimal >= 0 con máximo 2 decimales.' })
  @Allow()
  precioBase!: unknown;

  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) @Allow() categoriaImpuesto!: unknown;

  @ApiPropertyOptional({ description: 'Proveedor de M4-001; `null` lo quita.' })
  @Allow()
  proveedorPreferidoId?: unknown;

  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CrearProductoDto {
  @ApiProperty({ example: 'AMX-250', description: 'Único en la clínica; no se puede editar.' })
  @Allow()
  codigo!: unknown;
  @ApiProperty({ example: 'Amoxicilina 250 mg' }) @Allow() nombre!: unknown;
  @ApiProperty({ example: 'Caja x 20 tabletas' }) @Allow() presentacion!: unknown;
  @ApiProperty({ enum: CATEGORIAS }) @Allow() categoria!: unknown;
  @ApiProperty({ enum: UNIDADES }) @Allow() unidad!: unknown;
  @ApiPropertyOptional() @Allow() requiereReceta?: unknown;
  @ApiProperty() @Allow() facturableEnAtencion!: unknown;
  @ApiPropertyOptional() @Allow() manejaLote?: unknown;
  @ApiProperty({ example: '1200.00' }) @Allow() precioBase!: unknown;
  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) @Allow() categoriaImpuesto!: unknown;
  @ApiPropertyOptional() @Allow() proveedorPreferidoId?: unknown;
}

export class ArchivarProductoDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  version!: number;
}

export class StockMinimoItemDto {
  @ApiProperty() sedeId!: string;
  @ApiProperty({ example: '50.00', description: 'Texto decimal >= 0 con máximo 2 decimales.' })
  stockMinimo!: string;
}

export class DefinirStockMinimoDto {
  @ApiProperty({ type: [StockMinimoItemDto], description: 'Cada sede debe estar en el token.' })
  @IsArray()
  @ArrayMaxSize(200)
  items!: unknown[];

  @ApiProperty({ example: 1, description: 'Versión del producto.' })
  @IsInt()
  @Min(1)
  version!: number;
}

export class ProductoCreadoDto {
  @ApiProperty() productoId!: string;
  @ApiProperty({ example: 1 }) version!: number;
}

export class ProductoDto {
  @ApiProperty() productoId!: string;
  @ApiProperty({ example: 'AMX-250' }) codigo!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() presentacion!: string;
  @ApiProperty({ enum: CATEGORIAS }) categoria!: string;
  @ApiProperty({ enum: UNIDADES }) unidad!: string;
  @ApiProperty() requiereReceta!: boolean;
  @ApiProperty() facturableEnAtencion!: boolean;
  @ApiProperty() manejaLote!: boolean;
  @ApiProperty({ example: '1200.00' }) precioBase!: string;
  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) categoriaImpuesto!: string;
  @ApiProperty({ nullable: true, type: String }) proveedorPreferidoId!: string | null;
  @ApiProperty({ enum: ['ACTIVO', 'ARCHIVADO'] }) estado!: string;
  @ApiProperty({ description: 'Se envía de vuelta al editar.' }) version!: number;
  @ApiProperty({ type: [StockMinimoItemDto] }) stockMinimo!: StockMinimoItemDto[];
  @ApiProperty({ nullable: true, type: String, example: '2026-12-04T10:30:00-05:00' })
  actualizadoEn!: string | null;
}

export class PaginaProductosDto {
  @ApiProperty({ type: [ProductoDto] }) items!: ProductoDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}

export class CambioDePrecioDto {
  @ApiProperty() cambioId!: string;
  @ApiProperty({ nullable: true, type: String, example: '1200.00' }) precioAnterior!: string | null;
  @ApiProperty({ example: '1300.00' }) precioNuevo!: string;
  @ApiProperty({ nullable: true, type: String, enum: CATEGORIAS_DE_IMPUESTO })
  categoriaImpuestoAnterior!: string | null;
  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) categoriaImpuestoNueva!: string;
  @ApiProperty() cambiadoPor!: string;
  @ApiProperty({ example: '2026-12-04T10:30:00-05:00' }) cambiadoEn!: string;
}

export class HistorialDePreciosDto {
  @ApiProperty({ type: [CambioDePrecioDto] }) items!: CambioDePrecioDto[];
}
