// Feature M1-003
// Cuerpos, consultas y respuestas HTTP de «Tutores» (también documentan Swagger). El validador
// global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa el tipo de
// cada campo; las reglas (formato del documento, razón social del NIT, correo, teléfono) son del
// dominio. Los campos de texto opcionales aceptan también `null` (borrar el dato).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDefined, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { TIPOS_DE_DOCUMENTO } from '../../../../../domain/model/registro/documento-identidad';

export class ConsultaTutoresDto {
  @ApiPropertyOptional({
    description: 'Nombre, apellido o documento; al menos 2 caracteres; sin tildes ni mayúsculas.',
    example: 'perez',
  })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsString()
  pagina?: string;

  @ApiPropertyOptional({ example: '20', description: 'De 1 a 100.' })
  @IsOptional()
  @IsString()
  tamanoPagina?: string;
}

/** Los mismos campos al registrar y al editar (el PUT agrega `version`). */
export class RegistrarTutorDto {
  @ApiProperty({ enum: TIPOS_DE_DOCUMENTO })
  @IsDefined()
  tipoDocumento!: unknown;

  @ApiProperty({
    example: '1082345678',
    description:
      'CC: 5 a 10 dígitos; NIT: 9 o 10 dígitos; CE, PASAPORTE y PPT: 4 a 20 alfanuméricos.',
  })
  @IsString()
  numeroDocumento!: string;

  @ApiProperty({ example: 'Ana', description: 'Razón social si el documento es NIT.' })
  @IsString()
  nombres!: string;

  @ApiPropertyOptional({
    example: 'Pérez',
    description: 'Obligatorio salvo con NIT (con NIT no va).',
  })
  @IsOptional()
  apellidos?: unknown;

  @ApiPropertyOptional({ example: 'ana.perez@example.com' })
  @IsOptional()
  email?: unknown;

  @ApiPropertyOptional({ example: '3001234567', description: 'De 7 a 15 dígitos.' })
  @IsOptional()
  telefono?: unknown;

  @ApiPropertyOptional() @IsOptional() direccion?: unknown;
  @ApiPropertyOptional() @IsOptional() ciudad?: unknown;

  @ApiPropertyOptional({
    description:
      'Autorización expresa de recordatorios. Al registrar, por defecto falso. Al editar, si no se envía se conserva la actual.',
  })
  @IsOptional()
  @IsBoolean()
  aceptaRecordatorios?: boolean;
}

export class EditarTutorDto extends RegistrarTutorDto {
  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class TutorRegistradoDto {
  @ApiProperty() tutorId!: string;
  @ApiProperty({ example: 1 }) version!: number;
}

export class TutorDto {
  @ApiProperty() tutorId!: string;
  @ApiProperty({ enum: TIPOS_DE_DOCUMENTO }) tipoDocumento!: string;
  @ApiProperty({ example: '1082345678' }) numeroDocumento!: string;
  @ApiProperty({ example: 'Ana' }) nombres!: string;
  @ApiProperty({ nullable: true, type: String, example: 'Pérez' }) apellidos!: string | null;
  @ApiProperty({ example: 'Ana Pérez', description: 'Nombre o razón social.' }) nombre!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty({ nullable: true, type: String }) telefono!: string | null;
  @ApiProperty({ nullable: true, type: String }) direccion!: string | null;
  @ApiProperty({ nullable: true, type: String }) ciudad!: string | null;
  @ApiProperty() aceptaRecordatorios!: boolean;
  @ApiProperty({ description: 'Se envía de vuelta al editar.' }) version!: number;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-03T10:00:00-05:00' })
  actualizadoEn!: string | null;
}

export class TutorEncontradoDto extends TutorDto {
  @ApiProperty({ example: 0, description: 'Mascotas activas del tutor (0 hasta M1-004).' })
  mascotasActivas!: number;
}

export class PaginaTutoresDto {
  @ApiProperty({ type: [TutorEncontradoDto] }) items!: TutorEncontradoDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}
