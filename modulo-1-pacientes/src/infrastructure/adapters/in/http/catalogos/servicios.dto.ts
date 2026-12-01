// Feature M1-002
// Cuerpos, consultas y respuestas HTTP de «Servicios y tarifas» (también documentan Swagger). El
// validador global rechaza los campos que no existen (400 DATOS_INVALIDOS): por eso `PUT` no acepta
// `codigo`. Los importes llegan como texto decimal y los valida el dominio (`PRECIO_INVALIDO`).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Min,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';
import { LARGO_MAXIMO_NOMBRE_CATALOGO } from '../../../../../domain/model/catalogos/nombre-catalogo';
import {
  CATEGORIAS_DE_IMPUESTO,
  CATEGORIAS_DE_SERVICIO,
  PATRON_CODIGO_SERVICIO,
} from '../../../../../domain/model/catalogos/servicio-clinico';

const Recortar = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

const DESCRIPCION_PRECIO =
  'Texto decimal >= 0 con máximo 2 decimales (por ejemplo "60000.00"). Nunca un número JSON.';

export class ConsultaServiciosDto {
  @ApiPropertyOptional({ description: 'Texto que aparece en el código o en el nombre.' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: CATEGORIAS_DE_SERVICIO })
  @IsOptional()
  @IsIn(CATEGORIAS_DE_SERVICIO)
  categoria?: string;

  @ApiPropertyOptional({ description: 'Incluye los servicios archivados (por defecto no).' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  incluirArchivados?: boolean;

  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsString()
  pagina?: string;

  @ApiPropertyOptional({ example: '20', description: 'De 1 a 100.' })
  @IsOptional()
  @IsString()
  tamanoPagina?: string;
}

export class EditarServicioDto {
  @ApiProperty({ example: 'Consulta general' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  nombre!: string;

  @ApiProperty({ enum: CATEGORIAS_DE_SERVICIO })
  @IsIn(CATEGORIAS_DE_SERVICIO)
  categoria!: string;

  @ApiProperty({ example: 30, description: 'De 5 a 480 minutos, en múltiplos de 5.' })
  @IsInt()
  duracionMin!: number;

  @ApiProperty({ example: true, description: 'Si la agenda de M2 puede programarlo.' })
  @IsBoolean()
  agendable!: boolean;

  @ApiPropertyOptional({
    description: 'Por defecto verdadero en CIRUGIA y falso en las demás categorías.',
  })
  @IsOptional()
  @IsBoolean()
  requiereConsentimiento?: boolean;

  @ApiProperty({ type: String, example: '60000.00', description: DESCRIPCION_PRECIO })
  @IsDefined()
  precioBase!: unknown;

  @ApiPropertyOptional({
    example: { PEQUENO: '40000.00', GRANDE: '70000.00' },
    description:
      'Precio propio por tamaño (PEQUENO, MEDIANO, GRANDE, GIGANTE). El tamaño que falta usa el precio base. En la edición se reemplaza completo.',
  })
  @IsOptional()
  @IsObject()
  preciosPorTamano?: unknown;

  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO })
  @IsIn(CATEGORIAS_DE_IMPUESTO)
  categoriaImpuesto!: string;

  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class CrearServicioDto {
  @ApiProperty({
    example: 'CONS-GEN',
    description:
      'De 2 a 20 letras mayúsculas, dígitos o guiones. Único entre los no archivados. No se edita.',
  })
  @Recortar()
  @IsString()
  @Matches(PATRON_CODIGO_SERVICIO, {
    message: 'El código debe tener de 2 a 20 letras mayúsculas, dígitos o guiones',
  })
  codigo!: string;

  @ApiProperty({ example: 'Consulta general' })
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LARGO_MAXIMO_NOMBRE_CATALOGO)
  nombre!: string;

  @ApiProperty({ enum: CATEGORIAS_DE_SERVICIO })
  @IsIn(CATEGORIAS_DE_SERVICIO)
  categoria!: string;

  @ApiProperty({ example: 30, description: 'De 5 a 480 minutos, en múltiplos de 5.' })
  @IsInt()
  duracionMin!: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  agendable!: boolean;

  @ApiPropertyOptional({
    description: 'Por defecto verdadero en CIRUGIA y falso en las demás categorías.',
  })
  @IsOptional()
  @IsBoolean()
  requiereConsentimiento?: boolean;

  @ApiProperty({ type: String, example: '60000.00', description: DESCRIPCION_PRECIO })
  @IsDefined()
  precioBase!: unknown;

  @ApiPropertyOptional({ example: { PEQUENO: '40000.00', GRANDE: '70000.00' } })
  @IsOptional()
  @IsObject()
  preciosPorTamano?: unknown;

  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO })
  @IsIn(CATEGORIAS_DE_IMPUESTO)
  categoriaImpuesto!: string;
}

export class ArchivarServicioDto {
  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class PreciosPorTamanoDto {
  @ApiPropertyOptional({ example: '40000.00' }) PEQUENO?: string;
  @ApiPropertyOptional({ example: '50000.00' }) MEDIANO?: string;
  @ApiPropertyOptional({ example: '70000.00' }) GRANDE?: string;
  @ApiPropertyOptional({ example: '90000.00' }) GIGANTE?: string;
}

export class ServicioDto {
  @ApiProperty() servicioId!: string;
  @ApiProperty({ example: 'CONS-GEN' }) codigo!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty({ enum: CATEGORIAS_DE_SERVICIO }) categoria!: string;
  @ApiProperty({ example: 30 }) duracionMin!: number;
  @ApiProperty() agendable!: boolean;
  @ApiProperty() requiereConsentimiento!: boolean;
  @ApiProperty({ example: '60000.00' }) precioBase!: string;
  @ApiProperty({ type: PreciosPorTamanoDto }) preciosPorTamano!: PreciosPorTamanoDto;
  @ApiProperty({ enum: CATEGORIAS_DE_IMPUESTO }) categoriaImpuesto!: string;
  @ApiProperty() activo!: boolean;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-01T15:30:00-05:00' })
  archivadoEn!: string | null;
  @ApiProperty({ description: 'Se envía de vuelta al editar o archivar.' }) version!: number;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-01T15:30:00-05:00' })
  actualizadoEn!: string | null;
}

export class PaginaServiciosDto {
  @ApiProperty({ type: [ServicioDto] }) items!: ServicioDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}

export class HistorialPrecioDto {
  @ApiProperty() historialId!: string;
  @ApiProperty({ example: '60000.00' }) precioAnterior!: string;
  @ApiProperty({ example: '65000.00' }) precioNuevo!: string;
  @ApiProperty({ type: PreciosPorTamanoDto }) preciosPorTamanoAnterior!: PreciosPorTamanoDto;
  @ApiProperty({ type: PreciosPorTamanoDto }) preciosPorTamanoNuevo!: PreciosPorTamanoDto;
  @ApiProperty({ description: 'Usuario que hizo el cambio.' }) cambiadoPor!: string;
  @ApiProperty({ description: 'Su nombre cuando lo hizo.' }) cambiadoPorNombre!: string;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-01T15:30:00-05:00' })
  cambiadoEn!: string | null;
}

export class ListaHistorialDto {
  @ApiProperty({ type: [HistorialPrecioDto] }) items!: HistorialPrecioDto[];
}
