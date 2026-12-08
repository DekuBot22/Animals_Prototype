// Feature M4-011
// Consulta y respuestas HTTP de las alertas (también documentan Swagger). Las reglas son del dominio y
// los mensajes de validación salen del caso de uso, en español; aquí solo se acepta la forma.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, IsOptional, IsString, MaxLength } from 'class-validator';
import { TIPOS_DE_ALERTA } from '../../../../../domain/model/inventario/alerta';
import {
  DIAS_AVISO_MAXIMO,
  DIAS_AVISO_MINIMO,
} from '../../../../../domain/model/inventario/configuracion-alertas';

export class ConsultaAlertasDto {
  @ApiPropertyOptional({ enum: TIPOS_DE_ALERTA, description: 'Solo las alertas de este tipo.' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  tipo?: string;
}

export class ProductoDeAlertaDto {
  @ApiProperty() productoId!: string;
  @ApiProperty({ example: 'AMX-250' }) codigo!: string;
  @ApiProperty({ example: 'Amoxicilina 250 mg' }) nombre!: string;
  @ApiProperty({ example: 'TABLETA' }) unidad!: string;
}

export class LoteDeAlertaDto {
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0925', description: '`SIN-LOTE` es el lote técnico.' })
  codigoLote!: string;
}

export class AlertaDto {
  @ApiProperty({ enum: TIPOS_DE_ALERTA }) tipo!: string;
  @ApiProperty({ type: ProductoDeAlertaDto }) producto!: ProductoDeAlertaDto;
  @ApiPropertyOptional({ type: LoteDeAlertaDto, description: 'No viene en `STOCK_BAJO`.' })
  lote?: LoteDeAlertaDto;
  @ApiProperty({
    example: '30.00',
    description: 'Existencia disponible (`STOCK_BAJO`) o saldo del lote; texto decimal.',
  })
  cantidad!: string;
  @ApiPropertyOptional({ example: '50.00', description: 'Solo en `STOCK_BAJO`.' })
  stockMinimo?: string;
  @ApiPropertyOptional({ example: '2027-01-13', description: 'Solo en `POR_VENCER` y `VENCIDO`.' })
  fechaVencimiento?: string;
  @ApiPropertyOptional({
    example: 40,
    description: 'Solo en `POR_VENCER`: días que faltan (0 si vence hoy).',
  })
  diasParaVencer?: number;
}

export class AlertasDto {
  @ApiProperty({ type: [AlertaDto] }) items!: AlertaDto[];
}

export class ResumenDeAlertasDto {
  @ApiProperty({ example: 2 }) STOCK_BAJO!: number;
  @ApiProperty({ example: 1 }) EXISTENCIA_NEGATIVA!: number;
  @ApiProperty({ example: 4 }) POR_VENCER!: number;
  @ApiProperty({ example: 0 }) VENCIDO!: number;
}

export class ConfiguracionAlertasDto {
  @ApiProperty({ example: 60, description: 'De 1 a 365; 60 si nunca se ha cambiado.' })
  diasAvisoVencimiento!: number;
  @ApiProperty({
    example: 1,
    description: '0 si nunca se ha guardado; se envía de vuelta al cambiar.',
  })
  version!: number;
}

export class CambiarConfiguracionAlertasDto {
  @ApiProperty({
    type: 'integer',
    minimum: DIAS_AVISO_MINIMO,
    maximum: DIAS_AVISO_MAXIMO,
    example: 90,
  })
  @Allow()
  diasAvisoVencimiento!: unknown;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    example: 1,
    description: 'La versión leída. Obligatoria si ya existe una configuración guardada.',
  })
  @Allow()
  version?: unknown;
}
