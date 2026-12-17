// Feature M1-009
// Feature M2-012
// Cuerpos, consulta y respuestas HTTP de «Registrar atención clínica» (también documentan Swagger).
// El validador global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se revisa
// lo estructural; los tipos, los rangos del examen y las referencias son reglas del dominio.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsIn, IsInt, IsOptional, Min } from 'class-validator';

export class IniciarAtencionDto {
  @ApiProperty({ format: 'uuid', description: 'La mascota debe estar «Activa».' })
  @IsDefined()
  mascotaId!: unknown;

  @ApiProperty({ enum: ['CONSULTA', 'CONTROL', 'VACUNACION', 'URGENCIA', 'EVOLUCION'] })
  @IsDefined()
  tipo!: unknown;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Cita de M2 que originó la atención (una cita solo tiene una atención).',
  })
  @IsOptional()
  citaId?: unknown;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Hospitalización de M2: obligatoria en una EVOLUCION y no admitida en los demás tipos.',
  })
  @IsOptional()
  hospitalizacionId?: unknown;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  motivo?: unknown;
}

export class GuardarBorradorDto {
  @ApiPropertyOptional({ maxLength: 5000 }) @IsOptional() motivo?: unknown;
  @ApiPropertyOptional({ maxLength: 5000 }) @IsOptional() anamnesis?: unknown;
  @ApiPropertyOptional({ maxLength: 5000 }) @IsOptional() diagnosticoPresuntivo?: unknown;
  @ApiPropertyOptional({ maxLength: 5000 }) @IsOptional() diagnosticoDefinitivo?: unknown;
  @ApiPropertyOptional({ maxLength: 5000 }) @IsOptional() planTratamiento?: unknown;
  @ApiPropertyOptional({ maxLength: 5000 }) @IsOptional() observaciones?: unknown;

  @ApiPropertyOptional({
    description:
      'Signos vitales con sus rangos: `pesoKg` (0,01 a 999,99), `temperaturaC` (30 a 45), `frecuenciaCardiaca` (20 a 300), `frecuenciaRespiratoria` (5 a 150), `condicionCorporal` (1 a 9), `hidratacionPct` (0 a 100), `tllcSeg` (0 a 60), `mucosas` y `estadoMental` (texto). Los decimales van como texto.',
    example: { pesoKg: '12.40', temperaturaC: '38.5', frecuenciaCardiaca: 110 },
  })
  @IsOptional()
  examenFisico?: unknown;

  @ApiProperty({ example: 1, description: 'Versión de la atención que el cliente leyó.' })
  @IsInt()
  @Min(1)
  version!: number;
}

export class FinalizarAtencionDto {
  @ApiProperty({ example: 2, description: 'Versión de la atención que el cliente leyó.' })
  @IsInt()
  @Min(1)
  version!: number;
}

export class ConsultaDeBorradoresDto {
  @ApiProperty({
    enum: ['BORRADOR'],
    description: 'Solo se listan los borradores del veterinario.',
  })
  @IsIn(['BORRADOR'])
  estado!: 'BORRADOR';
}

export class AtencionIniciadaDto {
  @ApiProperty() atencionId!: string;
  @ApiProperty({ enum: ['BORRADOR'] }) estado!: string;
  @ApiProperty({ example: '2026-12-01T22:55:00-05:00' }) iniciadaEn!: string;
  @ApiProperty({ example: 1 }) version!: number;
}

export class BorradorGuardadoDto {
  @ApiProperty() atencionId!: string;
  @ApiProperty({ enum: ['BORRADOR'] }) estado!: string;
  @ApiProperty({ example: 2 }) version!: number;
}

export class AtencionFinalizadaRespuestaDto {
  @ApiProperty({ enum: ['FINALIZADA'] }) estado!: string;
  @ApiProperty({ example: '2026-12-01T23:40:00-05:00' }) finalizadaEn!: string;
}

export class AtencionDetalleDto {
  @ApiProperty() atencionId!: string;
  @ApiProperty({
    format: 'uri',
    description: 'Ingreso a hospitalización con la mascota y la atención seleccionadas.',
    example:
      'https://agenda.example.com/hospitalizacion/ingreso?mascotaId=9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d&atencionId=c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f',
  })
  urlIngresoHospitalizacion!: string;
  @ApiProperty({ enum: ['CONSULTA', 'CONTROL', 'VACUNACION', 'URGENCIA', 'EVOLUCION'] })
  tipo!: string;
  @ApiProperty({ enum: ['BORRADOR', 'FINALIZADA'] }) estado!: string;
  @ApiProperty() sedeId!: string;
  @ApiProperty({ nullable: true }) citaId!: string | null;
  @ApiProperty({ nullable: true }) hospitalizacionId!: string | null;
  @ApiProperty({ example: { mascotaId: '…', nombre: 'Luna', numeroHistoria: 'HC-000124' } })
  mascota!: { mascotaId: string; nombre: string; numeroHistoria: string };
  @ApiProperty({ example: { usuarioId: '…', nombre: 'Dra. Laura Gómez' } })
  veterinario!: { usuarioId: string; nombre: string };
  @ApiProperty() iniciadaEn!: string;
  @ApiProperty({ nullable: true }) finalizadaEn!: string | null;
  @ApiProperty({ nullable: true }) motivo!: string | null;
  @ApiProperty({ nullable: true }) anamnesis!: string | null;
  @ApiProperty({ nullable: true }) diagnosticoPresuntivo!: string | null;
  @ApiProperty({ nullable: true }) diagnosticoDefinitivo!: string | null;
  @ApiProperty({ nullable: true }) planTratamiento!: string | null;
  @ApiProperty({ nullable: true }) observaciones!: string | null;
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: true })
  examenFisico!: Record<string, unknown> | null;
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'Servicios aplicados; `precioBase` es nulo en un borrador y se congela al finalizar.',
  })
  servicios!: Array<Record<string, unknown>>;
  @ApiProperty({ type: 'array', items: { type: 'object', additionalProperties: true } })
  insumos!: Array<Record<string, unknown>>;
  @ApiProperty({ example: 3 }) version!: number;
}

export class BorradoresRespuestaDto {
  @ApiProperty({ type: 'array', items: { type: 'object', additionalProperties: true } })
  items!: Array<Record<string, unknown>>;
}
