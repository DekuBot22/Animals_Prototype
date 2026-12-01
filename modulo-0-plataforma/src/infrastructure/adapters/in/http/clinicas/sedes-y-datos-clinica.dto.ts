// Feature M0-003
// Cuerpos y respuestas HTTP de «Mi clínica y sedes» (también documentan Swagger). No hay campo
// `nit` ni `razonSocial`: el validador global rechaza los campos que no existen (400) y solo el
// superadministrador corrige esos datos.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { PLANES } from '../../../../../domain/model/clinicas/plan-suscripcion';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

const DESCRIPCION_VERSION = 'Versión que el cliente leyó (control de concurrencia).';

export class ActualizarClinicaDto {
  @ApiProperty({ example: 'Patitas Felices' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nombreComercial!: string;

  @ApiPropertyOptional({ example: '+57 605 4210000', description: 'Si no llega, queda en blanco.' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefono?: string;

  @ApiPropertyOptional({ example: 'Calle 15 # 4-20', description: 'Si no llega, queda en blanco.' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  direccion?: string;

  @ApiPropertyOptional({ example: 'Santa Marta', description: 'Si no llega, queda en blanco.' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  ciudad?: string;

  @ApiProperty({ example: 'America/Bogota', description: 'Zona IANA válida.' })
  @IsString()
  zonaHoraria!: string;

  @ApiProperty({ example: 1, description: DESCRIPCION_VERSION })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CrearSedeDto {
  @ApiProperty({
    example: 'Sede Norte',
    description: 'Único en la clínica, sin distinguir mayúsculas.',
  })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombre!: string;

  @ApiPropertyOptional({ example: 'Carrera 5 # 20-10' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  direccion?: string;

  @ApiPropertyOptional({ example: 'Santa Marta' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  ciudad?: string;

  @ApiPropertyOptional({ example: '+57 605 4210001' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefono?: string;
}

export class EditarSedeDto extends CrearSedeDto {
  @ApiProperty({ example: 1, description: DESCRIPCION_VERSION })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CambiarEstadoSedeDto {
  @ApiProperty({ description: 'true reactiva la sede; false la desactiva.' })
  @IsBoolean()
  activa!: boolean;

  @ApiProperty({ example: 1, description: DESCRIPCION_VERSION })
  @IsInt()
  @Min(1)
  version!: number;
}

export class ClinicaEditableDto {
  @ApiProperty() clinicaId!: string;
  @ApiProperty() nombreComercial!: string;
  @ApiProperty({ nullable: true, type: String }) telefono!: string | null;
  @ApiProperty({ nullable: true, type: String }) direccion!: string | null;
  @ApiProperty({ nullable: true, type: String }) ciudad!: string | null;
  @ApiProperty({ example: 'America/Bogota' }) zonaHoraria!: string;
  @ApiProperty({ enum: PLANES, description: 'Solo lectura: lo cambia el superadministrador.' })
  plan!: string;
  @ApiProperty({ description: 'Se envía de vuelta al guardar.' }) version!: number;
  @ApiProperty({ example: '2026-12-01T15:30:00-05:00' }) actualizadoEn!: string;
}

export class SedeDto {
  @ApiProperty() sedeId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty({ nullable: true, type: String }) direccion!: string | null;
  @ApiProperty({ nullable: true, type: String }) ciudad!: string | null;
  @ApiProperty({ nullable: true, type: String }) telefono!: string | null;
  @ApiProperty() activa!: boolean;
  @ApiProperty({ description: 'Se envía de vuelta al editar o cambiar el estado.' })
  version!: number;
  @ApiProperty({ example: '2026-12-01T15:30:00-05:00' }) actualizadoEn!: string;
}

export class ListaSedesDto {
  @ApiProperty({ type: [SedeDto] }) items!: SedeDto[];
}
