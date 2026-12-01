// Feature M0-004
// Cuerpos, consulta y respuestas HTTP de «Usuarios y roles» (también documentan Swagger). El
// validador global rechaza los campos que no existen (400): no hay `activo`, `clinicaId` ni
// `contrasena` en los cuerpos; la clínica sale del token.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { ROLES_ASIGNABLES } from '../../../../../domain/model/usuarios/usuario';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

const DESCRIPCION_VERSION = 'Versión que el cliente leyó (control de concurrencia).';
const ROLES = [...ROLES_ASIGNABLES];

export class CrearUsuarioDto {
  @ApiProperty({ example: 'Luis Gómez' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nombre!: string;

  @ApiProperty({
    example: 'luis@patitas.co',
    description: 'Único en toda la plataforma; se guarda en minúsculas.',
  })
  @Recortar()
  @IsEmail({}, { message: 'Debe ser un correo válido' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: ROLES, isArray: true, description: 'Al menos uno (nunca SUPERADMIN).' })
  @IsArray()
  @ArrayMaxSize(ROLES.length)
  @IsIn(ROLES, { each: true, message: `Cada rol debe ser uno de: ${ROLES.join(', ')}` })
  roles!: string[];

  @ApiProperty({ type: [String], description: 'Al menos una sede activa de la clínica.' })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true, message: 'Cada sede debe ser un identificador válido' })
  sedes!: string[];

  @ApiPropertyOptional({
    example: 'TP-12345',
    description: 'Obligatoria con el rol VETERINARIO; con los demás roles se ignora.',
  })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  tarjetaProfesional?: string;
}

/** El correo no se edita: no es un campo del cuerpo. */
export class EditarUsuarioDto {
  @ApiProperty({ example: 'Luis Gómez' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nombre!: string;

  @ApiProperty({ enum: ROLES, isArray: true })
  @IsArray()
  @ArrayMaxSize(ROLES.length)
  @IsIn(ROLES, { each: true, message: `Cada rol debe ser uno de: ${ROLES.join(', ')}` })
  roles!: string[];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true, message: 'Cada sede debe ser un identificador válido' })
  sedes!: string[];

  @ApiPropertyOptional({ example: 'TP-12345' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  tarjetaProfesional?: string;

  @ApiProperty({ example: 1, description: DESCRIPCION_VERSION })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CambiarEstadoUsuarioDto {
  @ApiProperty({ description: 'true reactiva al usuario; false lo desactiva.' })
  @IsBoolean()
  activo!: boolean;

  @ApiProperty({ example: 1, description: DESCRIPCION_VERSION })
  @IsInt()
  @Min(1)
  version!: number;
}

export class ConsultaUsuariosDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ description: 'Texto en el nombre o el correo.' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional()
  @IsIn(ROLES, { message: `Debe ser uno de: ${ROLES.join(', ')}` })
  rol?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Solo activos o solo inactivos.' })
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'Debe ser true o false' })
  activo?: string;
}

export class UsuarioDto {
  @ApiProperty() usuarioId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: ROLES, isArray: true }) roles!: string[];
  @ApiProperty({ type: [String], description: 'Identificadores de las sedes asignadas.' })
  sedes!: string[];
  @ApiProperty({ nullable: true, type: String }) tarjetaProfesional!: string | null;
  @ApiProperty() activo!: boolean;
  @ApiProperty({ description: 'Se envía de vuelta al editar o cambiar el estado.' })
  version!: number;
  @ApiProperty({ example: '2026-12-01T15:30:00-05:00' }) actualizadoEn!: string;
}

export class PaginaUsuariosDto {
  @ApiProperty({ type: [UsuarioDto] }) items!: UsuarioDto[];
  @ApiProperty() pagina!: number;
  @ApiProperty() tamanoPagina!: number;
  @ApiProperty() total!: number;
}

export class UsuarioCreadoDto {
  @ApiProperty() usuarioId!: string;
  @ApiProperty({ description: 'Se muestra una sola vez; el usuario debe cambiarla al entrar.' })
  contrasenaTemporal!: string;
}

export class ContrasenaTemporalDto {
  @ApiProperty({ description: 'Se muestra una sola vez; el usuario debe cambiarla al entrar.' })
  contrasenaTemporal!: string;
}
