// Feature M1-004
// Feature M1-005
// Cuerpos y respuestas HTTP de «Mascotas» (también documentan Swagger). El validador global
// rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa el tipo de cada
// campo; las reglas (microchip de 15 dígitos, peso, fecha no futura, enums) son del dominio. El
// peso llega como texto decimal (`"12.50"`), nunca como número JSON. Los textos opcionales aceptan
// también `null` (borrar el dato).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDefined, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { SEXOS, TAMANOS } from '../../../../../domain/model/registro/mascota';

/** Los mismos campos al registrar (más `tutorId`) y al editar (más `version`). */
export class DatosDeMascotaDto {
  @ApiProperty({ example: 'Luna' }) @IsString() nombre!: string;

  @ApiProperty({ format: 'uuid', description: 'Especie activa de la clínica (M1-001).' })
  @IsUUID()
  especieId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Raza de esa especie (M1-001).',
  })
  @IsOptional()
  @IsUUID()
  razaId?: string | null;

  @ApiProperty({ enum: SEXOS }) @IsDefined() sexo!: unknown;

  @ApiPropertyOptional({ example: '2023-05-14', description: '`YYYY-MM-DD`, no futura.' })
  @IsOptional()
  fechaNacimiento?: unknown;

  @ApiPropertyOptional({ description: 'La fecha es una estimación (la edad se muestra «aprox.»).' })
  @IsOptional()
  @IsBoolean()
  fechaNacimientoEstimada?: boolean;

  @ApiPropertyOptional({ example: 'Café con blanco' }) @IsOptional() color?: unknown;

  @ApiPropertyOptional({
    example: '985112003456789',
    description: '15 dígitos; único en la clínica.',
  })
  @IsOptional()
  microchip?: unknown;

  @ApiProperty() @IsDefined() esterilizado!: unknown;

  @ApiProperty({
    enum: TAMANOS,
    description: 'Decide el precio de los servicios con precio por tamaño.',
  })
  @IsDefined()
  tamano!: unknown;

  @ApiPropertyOptional({
    example: '12.00',
    description: 'Texto decimal de 0.01 a 999.99 kg, máximo 2 decimales. Nunca un número JSON.',
  })
  @IsOptional()
  pesoKg?: unknown;

  @ApiPropertyOptional({ example: 'Penicilina' }) @IsOptional() alergias?: unknown;
  @ApiPropertyOptional({ example: 'Insuficiencia renal' })
  @IsOptional()
  condicionesCronicas?: unknown;
  @ApiPropertyOptional({ example: 'Muerde al manipular las patas' })
  @IsOptional()
  alertaComportamiento?: unknown;
}

export class RegistrarMascotaDto extends DatosDeMascotaDto {
  @ApiProperty({ format: 'uuid', description: 'Tutor existente de la clínica (M1-003).' })
  @IsUUID()
  tutorId!: string;
}

export class EditarMascotaDto extends DatosDeMascotaDto {
  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CambiarTutorDto {
  @ApiProperty({ format: 'uuid', description: 'El tutor nuevo (de la misma clínica).' })
  @IsUUID()
  tutorId!: string;

  @ApiProperty({ example: 3, description: 'Versión de la mascota que el cliente leyó.' })
  @IsInt()
  @Min(1)
  version!: number;
}

export class MascotaRegistradaDto {
  @ApiProperty() mascotaId!: string;
  @ApiProperty({ example: 'HC-000124' }) numeroHistoria!: string;
  @ApiProperty({ example: 1 }) version!: number;
}

export class AlertaDto {
  @ApiProperty({ enum: ['ALERGIA', 'CONDICION_CRONICA', 'COMPORTAMIENTO'] }) tipo!: string;
  @ApiProperty({ example: 'Penicilina' }) descripcion!: string;
}

export class EdadDto {
  @ApiProperty({ example: 3 }) anios!: number;
  @ApiProperty({ example: 2 }) meses!: number;
  @ApiProperty({ description: 'Verdadero si la fecha de nacimiento es estimada («aprox.»).' })
  aproximada!: boolean;
}

export class FallecimientoDto {
  @ApiProperty({ example: '2026-12-04' }) fecha!: string;
  @ApiProperty({ nullable: true, type: String, example: 'Insuficiencia renal' }) causa!:
    | string
    | null;
  @ApiProperty({ nullable: true, type: String, description: 'Quién lo registró.' })
  registradoPor!: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-05T09:00:00-05:00' })
  registradaEn!: string | null;
}

export class MascotaDto {
  @ApiProperty() mascotaId!: string;
  @ApiProperty() tutorId!: string;
  @ApiProperty({ example: 'HC-000124' }) numeroHistoria!: string;
  @ApiProperty({ example: 'Luna' }) nombre!: string;
  @ApiProperty() especieId!: string;
  @ApiProperty({ nullable: true, type: String }) razaId!: string | null;
  @ApiProperty({ enum: SEXOS }) sexo!: string;
  @ApiProperty({ nullable: true, type: String, example: '2023-05-14' }) fechaNacimiento!:
    | string
    | null;
  @ApiProperty() fechaNacimientoEstimada!: boolean;
  @ApiProperty({ nullable: true, type: EdadDto }) edad!: EdadDto | null;
  @ApiProperty({ nullable: true, type: String }) color!: string | null;
  @ApiProperty({ nullable: true, type: String }) microchip!: string | null;
  @ApiProperty() esterilizado!: boolean;
  @ApiProperty({ enum: TAMANOS }) tamano!: string;
  @ApiProperty({ nullable: true, type: String, example: '12.00' }) pesoKg!: string | null;
  @ApiProperty({ nullable: true, type: String }) alergias!: string | null;
  @ApiProperty({ nullable: true, type: String }) condicionesCronicas!: string | null;
  @ApiProperty({ nullable: true, type: String }) alertaComportamiento!: string | null;
  @ApiProperty({ type: [AlertaDto], description: 'Una alerta por cada dato de alerta escrito.' })
  alertas!: AlertaDto[];
  @ApiProperty({ enum: ['ACTIVA', 'FALLECIDA'] }) estado!: string;
  @ApiProperty({
    nullable: true,
    type: FallecimientoDto,
    description: 'Solo en una mascota FALLECIDA (M1-005).',
  })
  fallecimiento!: FallecimientoDto | null;
  @ApiProperty({ description: 'Se envía de vuelta al editar.' }) version!: number;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-03T10:00:00-05:00' })
  actualizadoEn!: string | null;
}

export class MascotasDeTutorDto {
  @ApiProperty({ type: [MascotaDto] }) items!: MascotaDto[];
}

export class CambioDeTutorDto {
  @ApiProperty() tutorAnteriorId!: string;
  @ApiProperty() tutorNuevoId!: string;
  @ApiProperty() cambiadoPor!: string;
  @ApiProperty({ example: '2026-12-03T10:00:00-05:00' }) cambiadoEn!: string;
}

export class MascotaConHistorialDto extends MascotaDto {
  @ApiProperty({ type: [CambioDeTutorDto], description: 'Del cambio más reciente al más antiguo.' })
  historialDeTutor!: CambioDeTutorDto[];
}
