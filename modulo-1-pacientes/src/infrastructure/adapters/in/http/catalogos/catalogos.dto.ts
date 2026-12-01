// Feature M1-001
// Cuerpos, consultas y respuestas HTTP de «Especies y vacunas» (también documentan Swagger). El
// validador global rechaza los campos que no existen (400 DATOS_INVALIDOS).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PATRON_CODIGO_ESPECIE } from '../../../../../domain/model/catalogos/especie';
import {
  MAXIMO_DOSIS_POR_ESQUEMA,
  PATRON_CODIGO_DOSIS,
} from '../../../../../domain/model/catalogos/esquema-vacunacion';
import { LARGO_MAXIMO_NOMBRE_CATALOGO } from '../../../../../domain/model/catalogos/nombre-catalogo';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

const DESCRIPCION_VERSION = 'Versión que el cliente leyó (control de concurrencia).';

export class ConsultaEspeciesDto {
  @ApiPropertyOptional({
    description: 'Incluye las inactivas (y sus razas inactivas). Solo ADMIN_CLINICA.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  incluirInactivas?: boolean;
}

export class CrearEspecieDto {
  @ApiProperty({ example: 'CANINO', description: 'Letras mayúsculas o guion bajo, de 3 a 20.' })
  @Recortar()
  @IsString()
  @Matches(PATRON_CODIGO_ESPECIE, {
    message: 'El código debe tener de 3 a 20 letras mayúsculas o guiones bajos',
  })
  codigo!: string;

  @ApiProperty({ example: 'Canino' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  nombre!: string;
}

export class ActualizarEspecieDto {
  @ApiProperty({ example: 'Canino' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  nombre!: string;

  @ApiProperty({ description: 'false desactiva la especie; true la reactiva.' })
  @IsBoolean()
  activa!: boolean;

  @ApiProperty({ example: 1, description: DESCRIPCION_VERSION })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CrearRazaDto {
  @ApiProperty({
    example: 'Criollo',
    description: 'Único por especie, sin distinguir mayúsculas.',
  })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  nombre!: string;
}

export class ActualizarRazaDto extends CrearRazaDto {
  @ApiProperty({ description: 'false desactiva la raza; true la reactiva.' })
  @IsBoolean()
  activa!: boolean;

  @ApiProperty({ example: 1, description: DESCRIPCION_VERSION })
  @IsInt()
  @Min(1)
  version!: number;
}

export class DosisEntradaDto {
  @ApiProperty({ example: 'RABIA', description: 'Estable: es el que viaja en VACUNA_APLICADA.' })
  @Recortar()
  @IsString()
  @Matches(PATRON_CODIGO_DOSIS, {
    message: 'El código debe tener de 2 a 30 letras mayúsculas, dígitos o guiones bajos',
  })
  dosisCodigo!: string;

  @ApiProperty({ example: 'Rabia' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  nombre!: string;

  @ApiProperty({ example: 1, description: 'Entero desde 1.' })
  @IsInt()
  @Min(1)
  orden!: number;

  @ApiProperty({ example: 12, description: 'Semanas de vida desde las que aplica (desde 0).' })
  @IsInt()
  @Min(0)
  edadMinimaSemanas!: number;

  @ApiPropertyOptional({
    example: 365,
    nullable: true,
    description: 'Días hasta la próxima dosis (desde 1). Sin intervalo = última dosis del esquema.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  intervaloDias?: number | null;
}

export class ReemplazarEsquemaDto {
  @ApiProperty({ example: 'Esquema canino' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  nombre!: string;

  @ApiProperty({
    type: [DosisEntradaDto],
    description: 'El esquema completo: la dosis que no viene queda inactiva (no se borra).',
  })
  @IsArray()
  @ArrayMaxSize(MAXIMO_DOSIS_POR_ESQUEMA)
  @ValidateNested({ each: true })
  @Type(() => DosisEntradaDto)
  dosis!: DosisEntradaDto[];

  @ApiPropertyOptional({
    example: 1,
    description: `${DESCRIPCION_VERSION} Obligatoria si el esquema ya existe.`,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  version?: number;
}

export class RazaDto {
  @ApiProperty() razaId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() activa!: boolean;
  @ApiProperty({ description: 'Se envía de vuelta al editar.' }) version!: number;
}

export class EspecieDto {
  @ApiProperty() especieId!: string;
  @ApiProperty({ example: 'CANINO' }) codigo!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() activa!: boolean;
  @ApiProperty({ description: 'Se envía de vuelta al editar.' }) version!: number;
  @ApiProperty({ type: [RazaDto] }) razas!: RazaDto[];
}

export class ListaEspeciesDto {
  @ApiProperty({ type: [EspecieDto] }) items!: EspecieDto[];
}

export class DosisDto {
  @ApiProperty({ example: 'RABIA' }) dosisCodigo!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() orden!: number;
  @ApiProperty() edadMinimaSemanas!: number;
  @ApiProperty({ nullable: true, type: Number }) intervaloDias!: number | null;
  @ApiProperty() activa!: boolean;
}

export class EsquemaDto {
  @ApiProperty() especieId!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Nulo si no hay esquema guardado.' })
  nombre!: string | null;
  @ApiProperty({ description: '0 si no hay esquema guardado.' }) version!: number;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-01T15:30:00-05:00' })
  actualizadoEn!: string | null;
  @ApiProperty({ type: [DosisDto] }) dosis!: DosisDto[];
}
