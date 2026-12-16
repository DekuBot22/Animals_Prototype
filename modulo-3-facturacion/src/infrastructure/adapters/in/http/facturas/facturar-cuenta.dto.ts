// Feature M3-010
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

const enMinusculas = ({ value }: { value: unknown }): unknown => {
  if (typeof value === 'string') return value.toLowerCase();
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === 'string' ? item.toLowerCase() : item));
  }
  return value;
};

export const MAXIMO_CARGOS_POR_FACTURA = 500;
export const MAXIMO_BUSQUEDA = 100;

export class EmitirFacturaDto {
  @ApiProperty({ format: 'uuid', description: 'Tutor dueño de la cuenta.' })
  @Transform(enMinusculas)
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  tutorId!: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: MAXIMO_CARGOS_POR_FACTURA,
    uniqueItems: true,
    description: 'Cargos pendientes que se facturan; todos del tutor y de la sede activa.',
  })
  @Transform(enMinusculas)
  @IsArray({ message: 'Debe ser una lista de cargos.' })
  @ArrayMaxSize(MAXIMO_CARGOS_POR_FACTURA, {
    message: `Admite hasta ${MAXIMO_CARGOS_POR_FACTURA} cargos por factura.`,
  })
  @ArrayUnique({ message: 'No repita cargos.' })
  @IsUUID('all', { each: true, message: 'Cada cargo debe ser un identificador válido.' })
  cargoIds!: string[];

  @ApiPropertyOptional({
    description:
      'Sin este objeto, el adquiriente es el tutor. `tipo`: TUTOR, CONSUMIDOR_FINAL u OTRO. ' +
      'Con OTRO se piden tipoDocumento (CC, CE, NIT, PASAPORTE, PPT), numeroDocumento y nombre; ' +
      'email, direccion y ciudad son opcionales.',
    example: { tipo: 'TUTOR' },
  })
  @Allow()
  adquiriente?: unknown;
}

export class ConsultaCuentasDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ maxLength: MAXIMO_BUSQUEDA, description: 'Nombre o documento del tutor.' })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(MAXIMO_BUSQUEDA, { message: `Admite hasta ${MAXIMO_BUSQUEDA} caracteres.` })
  q?: string;
}

export class ConsultaFacturasDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({
    maxLength: MAXIMO_BUSQUEDA,
    description: 'Número exacto, o nombre o documento del adquiriente.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(MAXIMO_BUSQUEDA, { message: `Admite hasta ${MAXIMO_BUSQUEDA} caracteres.` })
  q?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'Primer día incluido, en la zona de la clínica.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser una fecha AAAA-MM-DD.' })
  desde?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'Último día incluido, en la zona de la clínica.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser una fecha AAAA-MM-DD.' })
  hasta?: string;

  @ApiPropertyOptional({ enum: ['EMITIDA', 'ANULADA'] })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  estado?: string;

  @ApiPropertyOptional({ enum: ['PENDIENTE', 'PARCIAL', 'PAGADA'] })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  estadoPago?: string;
}

export class DescartarCargoDto {
  @ApiProperty({ minLength: 10, maxLength: 500, example: 'Cortesía de la clínica.' })
  @Allow()
  motivo!: unknown;
}
