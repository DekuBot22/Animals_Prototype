// Feature M4-003
// Cuerpos, consultas y respuestas HTTP de «Entradas de mercancía» (también documentan Swagger). El
// validador global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa lo
// mínimo; las reglas (lote por producto, cantidades, costos) son del dominio. Cantidades y costos
// viajan como texto decimal (`"100.00"`), nunca como número.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, IsOptional, IsString, MaxLength } from 'class-validator';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

export class ItemDeEntradaDto {
  @ApiProperty({ description: 'Producto activo de la clínica (M4-002).' })
  productoId!: string;

  @ApiPropertyOptional({
    example: 'AMX0925',
    description:
      'Obligatorio en productos que manejan lote (medicamentos y vacunas); en los demás se ignora y va al lote técnico `SIN-LOTE`. Se guarda en mayúsculas.',
  })
  codigoLote?: string;

  @ApiPropertyOptional({
    example: '2027-09-30',
    description:
      'AAAA-MM-DD. Obligatoria con lote; no puede haber pasado (día local de la clínica).',
  })
  fechaVencimiento?: string;

  @ApiProperty({ example: '100.00', description: 'Texto decimal > 0 con máximo 2 decimales.' })
  cantidad!: string;

  @ApiProperty({ example: '850.00', description: 'Texto decimal >= 0 con máximo 2 decimales.' })
  costoUnitario!: string;
}

export class RegistrarEntradaDto {
  @ApiProperty({ description: 'Proveedor activo de la clínica (M4-001).' })
  @Allow()
  proveedorId!: unknown;

  @ApiProperty({ example: 'FV-10234', description: 'Factura o remisión del proveedor (hasta 60).' })
  @Allow()
  documentoProveedor!: unknown;

  @ApiProperty({ type: [ItemDeEntradaDto], description: 'De 1 a 200 ítems.' })
  @Allow()
  items!: unknown;

  @ApiPropertyOptional({ description: 'Hasta 500 caracteres.' })
  @Allow()
  observaciones?: unknown;
}

export class ConsultaEntradasDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Día local de la clínica (incluido).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  desde?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Día local de la clínica (incluido).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  hasta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(36)
  proveedorId?: string;
}

export class LoteResultanteDto {
  @ApiProperty() productoId!: string;
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: '100.00', description: 'Existencia del lote tras la entrada.' })
  cantidadDisponible!: string;
}

export class EntradaRegistradaDto {
  @ApiProperty() entradaId!: string;
  @ApiProperty({ type: [LoteResultanteDto] }) lotes!: LoteResultanteDto[];
}

export class EntradaDto {
  @ApiProperty() entradaId!: string;
  @ApiProperty() sedeId!: string;
  @ApiProperty() proveedorId!: string;
  @ApiProperty({ example: 'Droguería Veterinaria S.A.S.' }) proveedor!: string;
  @ApiProperty({ example: 'FV-10234' }) documentoProveedor!: string;
  @ApiProperty({ nullable: true, type: String }) observaciones!: string | null;
  @ApiProperty({ example: '2026-12-04T10:30:00-05:00' }) recibidaEn!: string;
  @ApiProperty() recibidaPor!: string;
  @ApiProperty({ example: 2 }) totalItems!: number;
  @ApiProperty({ example: '85000.00', description: 'Suma de cantidad × costo.' })
  valorTotal!: string;
}

export class ItemDeEntradaVistaDto {
  @ApiProperty() itemId!: string;
  @ApiProperty() productoId!: string;
  @ApiProperty({ example: 'AMX-250' }) productoCodigo!: string;
  @ApiProperty() productoNombre!: string;
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0925' }) codigoLote!: string;
  @ApiProperty({ nullable: true, type: String, example: '2027-09-30' })
  fechaVencimiento!: string | null;
  @ApiProperty({ example: '100.00' }) cantidad!: string;
  @ApiProperty({ example: '850.00' }) costoUnitario!: string;
  @ApiProperty({ example: '85000.00' }) subtotal!: string;
}

export class EntradaDetalleDto extends EntradaDto {
  @ApiProperty({ type: [ItemDeEntradaVistaDto] }) items!: ItemDeEntradaVistaDto[];
}

export class PaginaEntradasDto {
  @ApiProperty({ type: [EntradaDto] }) items!: EntradaDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}
