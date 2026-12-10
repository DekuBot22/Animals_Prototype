// Feature M2-001
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MOTIVOS_BLOQUEO, type MotivoBloqueo } from '../../../../../domain/model/horarios/bloqueo';

export const VETERINARIO_EJEMPLO = '44444444-4444-4444-8444-444444444444';
export const SEDE_EJEMPLO = '22222222-2222-4222-8222-222222222222';

class FranjaDto {
  @ApiProperty({ format: 'uuid', example: SEDE_EJEMPLO })
  @IsUUID()
  sedeId!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  @IsInt()
  diaSemana!: number;

  @ApiProperty({ example: '08:00' })
  @IsString()
  horaInicio!: string;

  @ApiProperty({ example: '12:00', description: '24:00 es válido como hora de fin.' })
  @IsString()
  horaFin!: string;
}

export class ReemplazarFranjasDto {
  @ApiProperty({
    type: [FranjaDto],
    description: 'La lista vacía elimina las franjas del veterinario.',
  })
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => FranjaDto)
  franjas!: FranjaDto[];

  @ApiPropertyOptional({ example: 1, description: 'Requerida si el veterinario tiene franjas.' })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  version?: number;
}

export class FiltroBloqueosDto {
  @ApiPropertyOptional({ format: 'uuid', example: VETERINARIO_EJEMPLO })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsUUID()
  veterinarioId?: string;

  @ApiPropertyOptional({ format: 'date-time', example: '2026-12-20T00:00:00-05:00' })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsString()
  desde?: string;

  @ApiPropertyOptional({ format: 'date-time', example: '2026-12-27T00:00:00-05:00' })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsString()
  hasta?: string;
}

export class RegistrarBloqueoDto {
  @ApiProperty({ format: 'uuid', example: VETERINARIO_EJEMPLO })
  @IsUUID()
  veterinarioId!: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-20T00:00:00-05:00' })
  @IsString()
  inicio!: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-27T00:00:00-05:00' })
  @IsString()
  fin!: string;

  @ApiProperty({ enum: [...MOTIVOS_BLOQUEO] })
  @IsIn(MOTIVOS_BLOQUEO)
  motivo!: MotivoBloqueo;

  @ApiPropertyOptional({ example: 'Vacaciones de fin de año' })
  @ValidateIf((_, valor: unknown) => valor !== undefined)
  @IsString()
  observacion?: string;
}

export class ParametroVeterinarioDto {
  @IsUUID()
  veterinarioId!: string;
}

export class ParametroBloqueoDto {
  @IsUUID()
  bloqueoId!: string;
}
