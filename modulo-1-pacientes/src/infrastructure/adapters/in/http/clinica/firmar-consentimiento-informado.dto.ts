// Feature M1-012
// Cuerpos y respuestas HTTP de «Firmar consentimiento informado» (también documentan Swagger). El
// validador global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se exige que
// vengan los obligatorios; los tipos y las reglas son del dominio (`consentimiento-informado.ts`,
// `firma-png.ts`), que reúne todos los problemas en `detalles`, como M1-009, M1-010 y M1-011.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsOptional } from 'class-validator';

export class FirmanteDto {
  @ApiProperty({
    enum: ['TUTOR', 'AUTORIZADO'],
    description: 'Si firma el tutor o la persona que él autorizó en el momento.',
  })
  tipo!: 'TUTOR' | 'AUTORIZADO';

  @ApiProperty({ example: 'Ana Pérez' })
  nombre!: string;

  @ApiProperty({ example: 'CC', enum: ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'] })
  tipoDocumento!: string;

  @ApiProperty({ example: '1082345678' })
  numeroDocumento!: string;

  @ApiPropertyOptional({
    example: 'Hermano del tutor',
    description:
      'Texto libre (hasta 100 caracteres). Solo cuando firma una persona autorizada; con `TUTOR` se rechaza.',
  })
  relacionConTutor?: string;
}

export class FirmarConsentimientoDto {
  @ApiProperty({ enum: ['CIRUGIA', 'ANESTESIA', 'EUTANASIA', 'OTRO'] })
  @IsDefined()
  tipo!: unknown;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'La línea de servicio de la atención que lo exige (opcional).',
  })
  @IsOptional()
  servicioLineaId?: unknown;

  @ApiProperty({
    example: 'Autorizo la cirugía de mi mascota y declaro que se me explicaron los riesgos...',
    description:
      'El texto que se aceptó, tal cual (la pantalla ofrece uno fijo por tipo que el veterinario puede completar). Hasta 10000 caracteres.',
  })
  @IsDefined()
  texto!: unknown;

  @ApiProperty({ type: FirmanteDto })
  @IsDefined()
  firmante!: unknown;

  @ApiProperty({
    description:
      'Imagen PNG de la firma en base64 (sin prefijo `data:`), hasta 200 KB ya decodificada. Se guarda tal cual.',
  })
  @IsOptional()
  firmaPng?: unknown;
}

export class ConsentimientoFirmadoDto {
  @ApiProperty({ format: 'uuid' })
  consentimientoId!: string;

  @ApiProperty({ example: '2026-12-01T22:55:00-05:00' })
  firmadoEn!: string;
}

export class ConsentimientoImpresionDto {
  @ApiProperty({ format: 'uuid' })
  consentimientoId!: string;

  @ApiProperty({ format: 'uuid' })
  atencionId!: string;

  @ApiProperty({ enum: ['CIRUGIA', 'ANESTESIA', 'EUTANASIA', 'OTRO'] })
  tipo!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  servicioLineaId!: string | null;

  @ApiProperty({ description: 'El texto aceptado, tal como se firmó.' })
  texto!: string;

  @ApiProperty({
    example: {
      tipo: 'AUTORIZADO',
      nombre: 'Luis Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: '79123456',
      relacionConTutor: 'Hermano del tutor',
    },
  })
  firmante!: {
    tipo: 'TUTOR' | 'AUTORIZADO';
    nombre: string;
    tipoDocumento: string;
    numeroDocumento: string;
    relacionConTutor: string | null;
  };

  @ApiProperty({ description: 'La imagen PNG de la firma en base64, tal como se firmó.' })
  firmaPng!: string;

  @ApiProperty({ example: '2026-12-01T22:55:00-05:00' })
  firmadoEn!: string;

  @ApiProperty({ example: { mascotaId: '...', nombre: 'Luna', numeroHistoria: 'HC-000124' } })
  mascota!: { mascotaId: string; nombre: string; numeroHistoria: string };

  @ApiProperty({
    example: {
      tutorId: '...',
      nombre: 'Ana Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
    },
  })
  tutor!: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };

  @ApiProperty({ example: { usuarioId: '...', nombre: 'Dra. Laura Gómez' } })
  veterinario!: { usuarioId: string; nombre: string };
}
