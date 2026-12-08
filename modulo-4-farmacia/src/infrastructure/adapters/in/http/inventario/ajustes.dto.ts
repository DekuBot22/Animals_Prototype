// Feature M4-005
// Cuerpo y respuesta HTTP de «Registrar ajuste de inventario» (también documentan Swagger). El
// validador global rechaza los campos que no existen (400 DATOS_INVALIDOS); las reglas son del
// dominio. Las cantidades viajan como texto decimal, nunca como número.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  MOTIVOS_DE_AJUSTE,
  TIPOS_DE_AJUSTE,
} from '../../../../../domain/model/inventario/ajuste-inventario';

export class RegistrarAjusteDto {
  @ApiProperty({ description: 'Producto activo de la clínica (M4-002).' })
  @Allow()
  productoId!: unknown;

  @ApiProperty({ description: 'Lote del producto en la sede activa.' })
  @Allow()
  loteId!: unknown;

  @ApiPropertyOptional({
    enum: TIPOS_DE_AJUSTE,
    description: 'Con `cantidad`, si el ajuste no es un conteo.',
  })
  @Allow()
  tipo?: unknown;

  @ApiPropertyOptional({ example: '2.00', description: 'Texto decimal > 0, máximo 2 decimales.' })
  @Allow()
  cantidad?: unknown;

  @ApiPropertyOptional({
    example: '8.00',
    description:
      'Conteo físico: lo contado en el estante (texto decimal >= 0). El sistema calcula la diferencia con la existencia del lote. No se combina con `tipo` y `cantidad`; exige el motivo CONTEO_FISICO.',
  })
  @Allow()
  cantidadContada?: unknown;

  @ApiProperty({ enum: MOTIVOS_DE_AJUSTE })
  @Allow()
  motivo!: unknown;

  @ApiPropertyOptional({ description: 'Obligatoria si el motivo es OTRO; hasta 500 caracteres.' })
  @Allow()
  observacion?: unknown;
}

export class AjusteRegistradoDto {
  @ApiProperty() ajusteId!: string;
  @ApiProperty({ enum: TIPOS_DE_AJUSTE }) tipo!: string;
  @ApiProperty({ example: '2.00', description: 'Siempre > 0; en un conteo, la diferencia.' })
  cantidad!: string;
  @ApiProperty({ example: '8.00', description: 'Existencia del lote tras el ajuste.' })
  saldoLote!: string;
}

export class ConsultaLotesDeAjusteDto {
  @ApiProperty({ description: 'Producto activo de la clínica.' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  productoId?: string;
}

export class LoteParaAjusteDto {
  @ApiProperty() loteId!: string;
  @ApiProperty({ example: 'AMX0925' }) codigoLote!: string;
  @ApiProperty({ nullable: true, example: '2027-09-30' }) fechaVencimiento!: string | null;
  @ApiProperty({ example: '0.00', description: 'Con signo si es negativo; puede ser 0.' })
  cantidadDisponible!: string;
  @ApiProperty() vencido!: boolean;
  @ApiProperty() negativo!: boolean;
}
