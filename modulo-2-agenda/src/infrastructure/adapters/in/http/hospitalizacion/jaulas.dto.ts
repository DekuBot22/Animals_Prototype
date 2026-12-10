// Feature M2-002
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Allow,
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  AREAS_JAULA,
  CATEGORIAS_IMPUESTO,
  ESTADOS_JAULA,
  TAMANOS_JAULA,
  type AreaJaula,
  type CamposJaula,
  type CategoriaImpuesto,
  type EstadoJaula,
  type TamanoJaula,
} from '../../../../../domain/model/hospitalizacion/jaula';

export const EJEMPLO_SEDE = '22222222-2222-4222-8222-222222222222';
export const EJEMPLO_JAULA = '55555555-5555-4555-8555-555555555555';

class CamposJaulaDto implements CamposJaula {
  @ApiProperty({ example: 'G-01', pattern: '^[A-Z0-9-]{2,10}$' })
  @IsString()
  codigo!: string;

  @ApiProperty({ enum: [...AREAS_JAULA], example: 'GENERAL' })
  @IsIn(AREAS_JAULA)
  area!: AreaJaula;

  @ApiProperty({ enum: [...TAMANOS_JAULA], example: 'GRANDE' })
  @IsIn(TAMANOS_JAULA)
  tamanoMaximo!: TamanoJaula;

  @ApiProperty({
    type: String,
    example: '80000.00',
    description: 'Importe decimal como texto, en COP.',
  })
  @Allow()
  tarifaNoche!: unknown;

  @ApiProperty({ enum: [...CATEGORIAS_IMPUESTO], example: 'GENERAL' })
  @IsIn(CATEGORIAS_IMPUESTO)
  categoriaImpuesto!: CategoriaImpuesto;
}

export class CrearJaulaDto extends CamposJaulaDto {
  @ApiProperty({ format: 'uuid', example: EJEMPLO_SEDE })
  @IsUUID()
  sedeId!: string;
}

export class EditarJaulaDto extends CamposJaulaDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  version!: number;
}

export class CambiarEstadoJaulaDto {
  @ApiProperty({ enum: [...ESTADOS_JAULA], example: 'FUERA_DE_SERVICIO' })
  @IsIn(ESTADOS_JAULA)
  estado!: EstadoJaula;

  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  version!: number;
}

function leerBooleano({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

export class FiltroJaulasAdminDto {
  @ApiProperty({ format: 'uuid', example: EJEMPLO_SEDE })
  @IsUUID()
  sedeId!: string;

  @ApiPropertyOptional({ type: Boolean, example: false })
  @Transform(leerBooleano)
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsBoolean()
  incluirArchivadas?: boolean;
}

export class FiltroJaulasOperativasDto {
  @ApiPropertyOptional({ enum: [...AREAS_JAULA], example: 'GENERAL' })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsIn(AREAS_JAULA)
  area?: AreaJaula;

  @ApiPropertyOptional({
    type: Boolean,
    example: true,
    description: 'Solo jaulas activas sin paciente.',
  })
  @Transform(leerBooleano)
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsBoolean()
  soloDisponibles?: boolean;
}

export class ParametroJaulaDto {
  @IsUUID()
  jaulaId!: string;
}
