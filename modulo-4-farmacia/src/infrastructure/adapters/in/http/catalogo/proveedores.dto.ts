// Feature M4-001
// Cuerpos, consultas y respuestas HTTP de «Proveedores» (también documentan Swagger). El validador
// global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa el tipo de
// cada campo; las reglas (NIT, correo, teléfono, días de entrega) son del dominio. Los campos
// opcionales aceptan también `null` (borrar el dato).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ConsultaPaginadaDto } from '../validacion/paginacion.dto';

export class ConsultaProveedoresDto extends ConsultaPaginadaDto {
  @ApiPropertyOptional({
    description: 'Razón social, contacto o NIT (sin distinguir mayúsculas).',
    example: 'distribuidora',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    description:
      'Solo activos (`true`) o solo inactivos (`false`). Sin valor, todos. El auxiliar de farmacia siempre recibe solo los activos.',
  })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: 'Debe ser true o false' })
  activo?: boolean;
}

/** Los mismos campos al crear y al editar (el PUT agrega `activo` y `version`). */
export class CrearProveedorDto {
  @ApiProperty({
    example: '900123456',
    description: 'NIT sin puntos ni dígito de verificación (de 5 a 15 dígitos).',
  })
  @IsString()
  nit!: string;

  @ApiProperty({ example: '8', description: 'Dígito de verificación (módulo 11).' })
  @IsString()
  digitoVerificacion!: string;

  @ApiProperty({ example: 'Distribuidora Veterinaria del Caribe S.A.S.' })
  @IsString()
  razonSocial!: string;

  @ApiPropertyOptional({ example: 'Marta Gómez' }) @IsOptional() contacto?: unknown;

  @ApiPropertyOptional({
    example: 'pedidos@proveedor.example',
    description: 'Necesario para enviar órdenes de compra.',
  })
  @IsOptional()
  email?: unknown;

  @ApiPropertyOptional({ example: '3001234567', description: 'De 7 a 15 dígitos.' })
  @IsOptional()
  telefono?: unknown;

  @ApiPropertyOptional() @IsOptional() direccion?: unknown;
  @ApiPropertyOptional() @IsOptional() ciudad?: unknown;

  @ApiPropertyOptional({ example: 3, description: 'Días de entrega, de 0 a 365.' })
  @IsOptional()
  diasEntrega?: unknown;
}

export class EditarProveedorDto extends CrearProveedorDto {
  @ApiProperty({ description: 'Falso inactiva al proveedor; verdadero lo reactiva.' })
  @IsBoolean()
  activo!: boolean;

  @ApiProperty({
    example: 1,
    description: 'Versión que el cliente leyó (control de concurrencia).',
  })
  @IsInt()
  @Min(1)
  version!: number;
}

export class ProveedorCreadoDto {
  @ApiProperty() proveedorId!: string;
  @ApiProperty({ example: 1 }) version!: number;
}

export class ProveedorDto {
  @ApiProperty() proveedorId!: string;
  @ApiProperty({ example: '900123456' }) nit!: string;
  @ApiProperty({ example: '8' }) digitoVerificacion!: string;
  @ApiProperty() razonSocial!: string;
  @ApiProperty({ nullable: true, type: String }) contacto!: string | null;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty({ nullable: true, type: String }) telefono!: string | null;
  @ApiProperty({ nullable: true, type: String }) direccion!: string | null;
  @ApiProperty({ nullable: true, type: String }) ciudad!: string | null;
  @ApiProperty({ nullable: true, type: Number }) diasEntrega!: number | null;
  @ApiProperty() activo!: boolean;
  @ApiProperty({ description: 'Se envía de vuelta al editar.' }) version!: number;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-04T10:00:00-05:00' })
  actualizadoEn!: string | null;
}

export class PaginaProveedoresDto {
  @ApiProperty({ type: [ProveedorDto] }) items!: ProveedorDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 1 }) total!: number;
}
