// Feature M1-005
// Cuerpo y respuesta HTTP de «Registrar fallecimiento» (también documentan Swagger). El validador
// global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa el tipo de
// `version`; las reglas de la fecha y la causa son del dominio.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsInt, IsOptional, Min } from 'class-validator';

export class RegistrarFallecimientoDto {
  @ApiProperty({
    example: '2026-12-04',
    description: '`YYYY-MM-DD`, entre el nacimiento de la mascota y hoy (zona de la clínica).',
  })
  @IsDefined()
  fecha!: unknown;

  @ApiPropertyOptional({ example: 'Insuficiencia renal', description: 'Hasta 500 caracteres.' })
  @IsOptional()
  causa?: unknown;

  @ApiProperty({ example: 3, description: 'Versión de la mascota que el cliente leyó.' })
  @IsInt()
  @Min(1)
  version!: number;
}

export class FallecimientoRegistradoDto {
  @ApiProperty() mascotaId!: string;
  @ApiProperty({ enum: ['FALLECIDA'] }) estado!: string;
  @ApiProperty({ example: 4 }) version!: number;
}
