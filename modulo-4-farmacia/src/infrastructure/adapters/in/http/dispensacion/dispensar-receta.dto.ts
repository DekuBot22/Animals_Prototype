// Feature M4-009
// Cuerpos, consultas y respuestas HTTP de «Recetas por dispensar» (también documentan Swagger). El
// validador global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa lo
// mínimo; las reglas (lote según el producto, cantidades, lo pendiente) son del dominio. Cantidades como
// texto decimal (`"14.00"`), nunca como número.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, IsOptional, IsString, MaxLength } from 'class-validator';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

export class LineaDeDispensacionDto {
  @ApiProperty({ description: 'El `itemId` de la receta (el que trae el detalle de la receta).' })
  itemId!: string;

  @ApiPropertyOptional({
    description:
      'Obligatorio si el producto maneja lote (de la sede, del producto y no vencido); si no lo maneja, no se indica (sale del lote técnico `SIN-LOTE`).',
    nullable: true,
    type: String,
  })
  loteId?: string | null;

  @ApiProperty({ example: '14', description: 'Texto decimal > 0 con máximo 2 decimales.' })
  cantidad!: string;
}

export class DispensarRecetaDto {
  @ApiProperty({
    type: [LineaDeDispensacionDto],
    description:
      'De 1 a 200 líneas. Un ítem puede venir en varias líneas (varios lotes); la suma por ítem no puede superar lo pendiente.',
  })
  @Allow()
  items!: unknown;
}

export class ConsultaRecetasDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({
    description: 'Texto en el código de la receta, la mascota o el documento del tutor.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ['PENDIENTE', 'PARCIAL'] })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  estado?: string;
}

export class RecetaPendienteDto {
  @ApiProperty() recetaId!: string;
  @ApiProperty({ example: 'RX-000045' }) codigo!: string;
  @ApiProperty({ enum: ['PENDIENTE', 'PARCIAL'] }) estado!: string;
  @ApiProperty() mascotaNombre!: string;
  @ApiProperty() tutorNombre!: string;
  @ApiProperty() tutorTipoDocumento!: string;
  @ApiProperty() tutorNumeroDocumento!: string;
  @ApiProperty({ example: '2026-12-01T23:40:00-05:00' }) emitidaEn!: string;
  @ApiProperty({ example: '2026-12-31' }) venceEn!: string;
  @ApiProperty() itemsPorDispensar!: number;
  @ApiProperty() itemsCompraAfuera!: number;
}

export class PaginaRecetasDto {
  @ApiProperty({ type: [RecetaPendienteDto] }) items!: RecetaPendienteDto[];
  @ApiProperty() pagina!: number;
  @ApiProperty() tamanoPagina!: number;
  @ApiProperty() total!: number;
}

export class LoteSugeridoDto {
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0925' }) codigoLote!: string;
  @ApiProperty({ example: '2027-09-30' }) fechaVencimiento!: string;
  @ApiProperty({ example: '6.00', description: 'Lo que se sugiere sacar de este lote (FEFO).' })
  cantidad!: string;
  @ApiProperty({ example: '6.00', description: 'Existencia del lote al consultar.' })
  existencia!: string;
}

export class LoteSinExistenciaDto {
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0825' }) codigoLote!: string;
  @ApiProperty({ example: '2027-03-31' }) fechaVencimiento!: string;
  @ApiProperty({ example: '0.00', description: 'Existencia del lote: 0.00 o negativa.' })
  existencia!: string;
}

export class ItemDeRecetaDto {
  @ApiProperty({ description: 'El `itemId` de M1.' }) itemId!: string;
  @ApiProperty() descripcion!: string;
  @ApiProperty() unidad!: string;
  @ApiProperty() indicaciones!: string;
  @ApiProperty({ example: '14.00' }) cantidadPrescrita!: string;
  @ApiProperty({ example: '0.00' }) cantidadDispensada!: string;
  @ApiProperty({ example: '14.00' }) pendiente!: string;
  @ApiProperty({ description: 'Falso si el ítem se compra afuera.' }) dispensable!: boolean;
  @ApiProperty() seCompraAfuera!: boolean;
  @ApiProperty({ nullable: true, type: String }) productoId!: string | null;
  @ApiProperty({ nullable: true, type: Boolean, description: 'Falso: se entrega sin elegir lote.' })
  manejaLote!: boolean | null;
  @ApiProperty({ type: [LoteSugeridoDto], description: 'Lotes vigentes de la sede en orden FEFO.' })
  lotesSugeridos!: LoteSugeridoDto[];
  @ApiProperty({
    type: [LoteSinExistenciaDto],
    description:
      'Lotes vigentes de la sede con existencia 0 o negativa (se entrega de ellos con advertencia).',
  })
  lotesSinExistencia!: LoteSinExistenciaDto[];
  @ApiProperty({ example: '0.00', description: 'Lo pendiente que los lotes no alcanzan a cubrir.' })
  sinCubrir!: string;
}

export class RecetaDetalleDto {
  @ApiProperty({
    description:
      'Datos de la receta: recetaId, codigo, estado, emitidaEn, venceEn, vencida, mascota, tutor y veterinario.',
  })
  receta!: Record<string, unknown>;
  @ApiProperty({ type: [ItemDeRecetaDto] }) items!: ItemDeRecetaDto[];
}

export class AdvertenciaDto {
  @ApiProperty() itemId!: string;
  @ApiProperty({ nullable: true, type: String }) loteId!: string | null;
  @ApiProperty({ example: 'EXISTENCIA_INSUFICIENTE' }) codigo!: string;
}

export class DispensacionRegistradaDto {
  @ApiProperty() dispensacionId!: string;
  @ApiProperty({ enum: ['PARCIAL', 'DISPENSADA'] }) estadoReceta!: string;
  @ApiProperty({ type: [AdvertenciaDto] }) advertencias!: AdvertenciaDto[];
}
