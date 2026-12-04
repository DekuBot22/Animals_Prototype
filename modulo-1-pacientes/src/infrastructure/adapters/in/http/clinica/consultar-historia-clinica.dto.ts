// Feature M1-013
// Feature M1-014
// Consulta y respuestas HTTP de «Consultar historia clínica» (también documentan Swagger). Los
// parámetros llegan como texto y los valida el dominio (`DATOS_INVALIDOS` con el campo).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { TIPOS_DE_REGISTRO } from '../../../../../domain/model/clinica/historia-clinica';

export class ConsultaHistoriaClinicaDto {
  @ApiPropertyOptional({ enum: TIPOS_DE_REGISTRO, description: 'Un solo tipo de registro.' })
  @IsOptional()
  @IsString()
  tipo?: string;

  @ApiPropertyOptional({
    example: '2026-01-01',
    description: 'Día AAAA-MM-DD de la clínica; desde su primer instante.',
  })
  @IsOptional()
  @IsString()
  desde?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Día AAAA-MM-DD de la clínica; hasta su último instante (el día entra completo).',
  })
  @IsOptional()
  @IsString()
  hasta?: string;

  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  @IsString()
  pagina?: string;

  @ApiPropertyOptional({ example: '20', description: 'De 1 a 100.' })
  @IsOptional()
  @IsString()
  tamanoPagina?: string;
}

export class AdendaDeHistoriaDto {
  @ApiProperty({ format: 'uuid' }) adendaId!: string;
  @ApiProperty({ example: 'El peso correcto es 12,8 kg' }) texto!: string;
  @ApiProperty({ format: 'uuid' }) autorId!: string;
  @ApiProperty({ example: 'Dr. Carlos Ruiz' }) autorNombre!: string;
  @ApiProperty({ example: '2026-12-02T09:15:00-05:00', description: 'Hora de la clínica.' })
  creadaEn!: string;
}

export class RegistroDeHistoriaDto {
  @ApiProperty({ enum: TIPOS_DE_REGISTRO }) tipo!: string;
  @ApiProperty({ example: '2026-12-01T22:55:00-05:00', description: 'Hora de la clínica.' })
  fecha!: string;
  @ApiProperty({ example: 'Consulta: Vómito desde ayer · Diagnóstico: Gastroenteritis' })
  resumen!: string;
  @ApiProperty({
    description: 'Identificador de la atención, vacuna aplicada, receta o consentimiento.',
  })
  referenciaId!: string;
  @ApiProperty({ description: 'La atención de la que sale el registro.' }) atencionId!: string;
  @ApiProperty({ nullable: true, type: String, example: 'Dra. Laura Gómez' })
  veterinarioNombre!: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Datos propios del tipo. ATENCION: tipoDeAtencion, motivo, anamnesis, diagnosticoPresuntivo, diagnosticoDefinitivo, planTratamiento, observaciones, pesoKg. VACUNA: nombreVacuna, dosis, codigoLote, proximaDosisFecha. RECETA: codigo, cantidadDeMedicamentos, venceEn. CONSENTIMIENTO: tipoDeConsentimiento, firmante, tipoDeFirmante.',
  })
  detalle!: Record<string, string | number | null>;
  @ApiPropertyOptional({
    type: [AdendaDeHistoriaDto],
    description:
      'Solo en los registros ATENCION: las adendas de la atención (autor y hora), de la más antigua a la más reciente; vacío si no tiene. Las adendas no se editan ni se borran.',
  })
  adendas?: AdendaDeHistoriaDto[];
}

export class PuntoDePesoDto {
  @ApiProperty() atencionId!: string;
  @ApiProperty({ example: '2026-12-01T22:55:00-05:00' }) fecha!: string;
  @ApiProperty({ example: '12.40', description: 'Texto decimal en kilogramos.' }) pesoKg!: string;
}

export class HistoriaClinicaDto {
  @ApiProperty({ type: [RegistroDeHistoriaDto] }) items!: RegistroDeHistoriaDto[];
  @ApiProperty({ example: 1 }) pagina!: number;
  @ApiProperty({ example: 20 }) tamanoPagina!: number;
  @ApiProperty({ example: 9, description: 'Registros que cumplen el filtro.' }) total!: number;
  @ApiProperty({
    type: [PuntoDePesoDto],
    description:
      'El peso de cada atención finalizada que lo registró, de la más antigua a la más reciente; no depende de los filtros ni de la página.',
  })
  curvaPeso!: PuntoDePesoDto[];
}
