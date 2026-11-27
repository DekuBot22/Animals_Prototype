// Feature M0-002
// Cuerpos, consultas y respuestas HTTP de las clínicas suscritas (también documentan Swagger).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PLANES } from '../../../../../domain/model/clinicas/plan-suscripcion';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

/** Quita los espacios de los extremos antes de validar (el NIT y el correo se comparan sin ellos). */
const Recortar = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class SedeInicialDto {
  @ApiProperty({ example: 'Sede Centro' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombre!: string;

  @ApiPropertyOptional({ example: 'Calle 15 # 4-20' })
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

  @ApiPropertyOptional({ example: '+57 605 4210000' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefono?: string;
}

export class AdministradorInicialDto {
  @ApiProperty({ example: 'Ana Pérez' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nombre!: string;

  @ApiProperty({ example: 'ana@patitas.co' })
  @Recortar()
  @IsEmail({}, { message: 'Debe ser un correo válido' })
  @MaxLength(254)
  email!: string;
}

export class RegistrarClinicaDto {
  @ApiProperty({ example: 'Patitas Felices SAS' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  razonSocial!: string;

  @ApiProperty({ example: 'Patitas Felices' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nombreComercial!: string;

  @ApiProperty({
    example: '900.123.456-7',
    description: 'Se normaliza: sin puntos, espacios ni el guion del dígito de verificación.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  nit!: string;

  @ApiPropertyOptional({
    example: 'America/Bogota',
    description: 'Zona IANA. Si no se indica, America/Bogota.',
  })
  @IsOptional()
  @IsString()
  zonaHoraria?: string;

  @ApiProperty({ enum: PLANES })
  @IsIn(PLANES, { message: 'Debe ser BASICO o PRO' })
  plan!: string;

  @ApiProperty({ type: SedeInicialDto })
  @IsObject()
  @ValidateNested()
  @Type(() => SedeInicialDto)
  primeraSede!: SedeInicialDto;

  @ApiProperty({ type: AdministradorInicialDto })
  @IsObject()
  @ValidateNested()
  @Type(() => AdministradorInicialDto)
  administrador!: AdministradorInicialDto;
}

export class ConsultaClinicasDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({ description: 'Texto en el nombre comercial, la razón social o el NIT.' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ['ACTIVA', 'SUSPENDIDA'] })
  @IsOptional()
  @IsIn(['ACTIVA', 'SUSPENDIDA'], { message: 'Debe ser ACTIVA o SUSPENDIDA' })
  estado?: string;
}

export class CambiarEstadoDto {
  @ApiProperty({ enum: ['ACTIVA', 'SUSPENDIDA'] })
  @IsIn(['ACTIVA', 'SUSPENDIDA'], { message: 'Debe ser ACTIVA o SUSPENDIDA' })
  estado!: string;

  @ApiPropertyOptional({ description: 'Obligatorio al suspender.', example: 'Falta de pago' })
  @Recortar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;

  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CambiarPlanDto {
  @ApiProperty({ enum: PLANES })
  @IsIn(PLANES, { message: 'Debe ser BASICO o PRO' })
  plan!: string;

  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class AdministradorRegistradoDto {
  @ApiProperty() usuarioId!: string;
  @ApiProperty() email!: string;
  @ApiProperty({
    description: 'Se entrega una sola vez; no se guarda en claro ni se vuelve a mostrar.',
  })
  contrasenaTemporal!: string;
}

export class ClinicaRegistradaDto {
  @ApiProperty() clinicaId!: string;
  @ApiProperty() sedeId!: string;
  @ApiProperty({ type: AdministradorRegistradoDto }) administrador!: AdministradorRegistradoDto;
}

export class ResumenClinicaDto {
  @ApiProperty() clinicaId!: string;
  @ApiProperty() nombreComercial!: string;
  @ApiProperty({ example: '9001234567' }) nit!: string;
  @ApiProperty({ enum: PLANES }) plan!: string;
  @ApiProperty({ enum: ['ACTIVA', 'SUSPENDIDA'] }) estado!: string;
  @ApiProperty({ description: 'Sedes activas.' }) sedes!: number;
  @ApiProperty() usuariosActivos!: number;
}

export class ClinicaDto extends ResumenClinicaDto {
  @ApiProperty() razonSocial!: string;
  @ApiProperty({ example: 'America/Bogota' }) zonaHoraria!: string;
  @ApiProperty({ nullable: true, type: String }) motivoSuspension!: string | null;
  @ApiProperty({ description: 'Se envía de vuelta al suspender, reactivar o cambiar el plan.' })
  version!: number;
  @ApiProperty({ example: '2026-12-01T15:30:00-05:00' }) creadoEn!: string;
  @ApiProperty({ example: '2026-12-01T15:30:00-05:00' }) actualizadoEn!: string;
}

export class PaginaClinicasDto {
  @ApiProperty({ type: [ResumenClinicaDto] }) items!: ResumenClinicaDto[];
  @ApiProperty() pagina!: number;
  @ApiProperty() tamanoPagina!: number;
  @ApiProperty() total!: number;
}
