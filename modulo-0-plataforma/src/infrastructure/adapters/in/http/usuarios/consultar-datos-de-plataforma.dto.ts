// Feature M0-005
// Consultas y respuestas HTTP de S-M0-01. Los nombres y tipos son los de `contratos-integracion.md`:
// un cambio de forma se acuerda con los demás módulos. El validador global rechaza (400) los
// parámetros que no existen.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ROLES_ASIGNABLES } from '../../../../../domain/model/usuarios/usuario';

const ROLES = [...ROLES_ASIGNABLES];
const Recortar = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class ConsultaUsuariosDePlataformaDto {
  @ApiProperty({ enum: ROLES, example: 'VETERINARIO', description: 'Obligatorio.' })
  @Recortar()
  @IsIn(ROLES, { message: `El rol es obligatorio y debe ser uno de: ${ROLES.join(', ')}` })
  rol!: string;

  @ApiPropertyOptional({ description: 'Solo los usuarios asignados a esta sede.' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  sedeId?: string;

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    default: 'true',
    description: 'Por defecto solo activos; `false` pide solo los inactivos.',
  })
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'Debe ser true o false' })
  activo?: string;
}

export class ConsultaSedesDePlataformaDto {
  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Sin el parámetro, todas.' })
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'Debe ser true o false' })
  activa?: string;
}

export class UsuarioDePlataformaDto {
  @ApiProperty({ format: 'uuid' }) usuarioId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: ROLES, isArray: true }) roles!: string[];
  @ApiProperty({ type: [String], description: 'Identificadores (uuid) de las sedes asignadas.' })
  sedes!: string[];
  @ApiProperty({ nullable: true, type: String }) tarjetaProfesional!: string | null;
  @ApiProperty() activo!: boolean;
}

export class ListaUsuariosDePlataformaDto {
  @ApiProperty({ type: [UsuarioDePlataformaDto] }) items!: UsuarioDePlataformaDto[];
}

export class SedeDePlataformaDto {
  @ApiProperty({ format: 'uuid' }) sedeId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() ciudad!: string;
  @ApiProperty() direccion!: string;
  @ApiProperty({ nullable: true, type: String }) telefono!: string | null;
  @ApiProperty() activa!: boolean;
}

export class ListaSedesDePlataformaDto {
  @ApiProperty({ type: [SedeDePlataformaDto] }) items!: SedeDePlataformaDto[];
}

export class ClinicaDePlataformaDto {
  @ApiProperty({ format: 'uuid' }) clinicaId!: string;
  @ApiProperty() nombreComercial!: string;
  @ApiProperty() razonSocial!: string;
  @ApiProperty() nit!: string;
  @ApiProperty({ example: 'America/Bogota' }) zonaHoraria!: string;
  @ApiProperty({ enum: ['BASICO', 'PRO'] }) plan!: string;
}
