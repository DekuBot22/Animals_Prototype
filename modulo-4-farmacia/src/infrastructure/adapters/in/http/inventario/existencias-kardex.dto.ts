// Feature M4-004
// Consultas y respuestas HTTP de «Existencias y kardex» (también documentan Swagger). Las reglas son
// del dominio; aquí solo se acepta la forma. Cantidades y saldos viajan como texto decimal.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CATEGORIAS } from '../../../../../domain/model/catalogo/producto';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

export class ConsultaExistenciasDto extends ConsultaPaginadaDto {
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
    example: 'true',
    description: 'true: solo los productos cuya existencia disponible está bajo el mínimo.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  soloBajoMinimo?: string;
}

export class ConsultaKardexDto extends ConsultaPaginadaDto {
  @ApiProperty({ description: 'Producto activo de la clínica.' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  productoId?: string;

  @ApiProperty({ example: '2026-12-01', description: 'Día local de la clínica (incluido).' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  desde?: string;

  @ApiProperty({
    example: '2026-12-31',
    description: 'Día local de la clínica (incluido); máximo 365 días después de `desde`.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  hasta?: string;

  @ApiPropertyOptional({ description: 'Solo los movimientos de ese lote.' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  loteId?: string;
}

export class LoteConsultadoDto {
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0925' }) codigoLote!: string;
  @ApiProperty({ example: '2027-09-30', nullable: true }) fechaVencimiento!: string | null;
  @ApiProperty({ example: '80.00' }) cantidadDisponible!: string;
  @ApiProperty({ description: 'Fecha anterior a hoy en la zona de la clínica; no suma.' })
  vencido!: boolean;
  @ApiProperty({ description: 'Saldo menor que 0: hay que ajustarlo.' }) negativo!: boolean;
}

export class ExistenciaDto {
  @ApiProperty() productoId!: string;
  @ApiProperty({ example: 'AMX-250' }) codigo!: string;
  @ApiProperty({ example: 'Amoxicilina 250 mg' }) nombre!: string;
  @ApiProperty({ example: 'TABLETA' }) unidad!: string;
  @ApiProperty({ example: '50.00' }) stockMinimo!: string;
  @ApiProperty({ example: '80.00', description: 'Suma de los lotes no vencidos.' })
  existencia!: string;
  @ApiProperty() bajoMinimo!: boolean;
  @ApiProperty({ type: [LoteConsultadoDto] }) lotes!: LoteConsultadoDto[];
}

export class PaginaExistenciasDto {
  @ApiProperty({ type: [ExistenciaDto] }) items!: ExistenciaDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}

export class MovimientoDeKardexDto {
  @ApiProperty() movimientoId!: string;
  @ApiProperty({ example: '2026-12-04T10:30:00-05:00' }) ocurridoEn!: string;
  @ApiProperty({ example: 'SALIDA_DISPENSACION' }) tipo!: string;
  @ApiProperty({ example: 'DISPENSACION' }) origenTipo!: string;
  @ApiProperty() origenId!: string;
  @ApiProperty({ example: 'RX-000045', nullable: true }) referencia!: string | null;
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0925' }) codigoLote!: string;
  @ApiProperty({ example: '-10.00' }) cantidad!: string;
  @ApiProperty({ example: '90.00' }) saldoLote!: string;
  @ApiProperty({ example: '850.00', nullable: true }) costoUnitario!: string | null;
  @ApiProperty({ nullable: true }) registradoPor!: string | null;
}

export class PaginaKardexDto {
  @ApiProperty({ type: [MovimientoDeKardexDto] }) items!: MovimientoDeKardexDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}
