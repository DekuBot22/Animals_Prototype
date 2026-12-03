// Feature M1-011
// Cuerpos y respuestas HTTP de «Emitir receta» (también documentan Swagger). El validador global
// rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se exige que vengan los
// obligatorios; los tipos y las reglas son del dominio (`receta.ts`, `item-receta.ts`), que reúne
// todos los problemas en `detalles`, como M1-009 y M1-010.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsOptional } from 'class-validator';

export class ItemRecetaDto {
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Producto de Farmacia (M4). Sin él es un medicamento externo: se compra afuera y Farmacia no lo dispensa.',
  })
  productoId?: string | null;

  @ApiProperty({ example: 'Amoxicilina 250 mg tabletas', description: 'Nombre y concentración.' })
  descripcion!: string;

  @ApiProperty({
    example: '14',
    description: 'Texto decimal mayor que 0 con hasta 2 decimales (nunca un número JSON).',
  })
  cantidad!: string;

  @ApiProperty({ example: 'TABLETA' })
  unidad!: string;

  @ApiProperty({
    example: '1 tableta cada 12 horas por 7 días',
    description: 'Dosis, frecuencia y duración.',
  })
  indicaciones!: string;
}

export class ReemplazarRecetaDto {
  @ApiPropertyOptional({
    example: 30,
    minimum: 1,
    maximum: 90,
    description: 'Días que vale la receta después de emitirse. Por defecto 30.',
  })
  @IsOptional()
  venceEnDias?: unknown;

  @ApiPropertyOptional({ example: 'Dar con comida.' })
  @IsOptional()
  observaciones?: unknown;

  @ApiProperty({
    type: [ItemRecetaDto],
    description: 'Al menos un medicamento; reemplaza todos los anteriores.',
  })
  @IsDefined()
  items!: unknown;

  @ApiProperty({ example: 3, description: 'Versión de la atención que tiene en pantalla.' })
  @IsDefined()
  version!: unknown;
}

export class RecetaGuardadaDto {
  @ApiProperty({ format: 'uuid' })
  recetaId!: string;

  @ApiProperty({ enum: ['BORRADOR'] })
  estado!: 'BORRADOR';

  @ApiProperty({ example: 1, description: 'Versión de la receta: sube cada vez que se reemplaza.' })
  version!: number;
}

export class ItemRecetaVistaDto {
  @ApiProperty({ format: 'uuid' })
  itemId!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  productoId!: string | null;

  @ApiProperty()
  descripcion!: string;

  @ApiProperty({ example: '14' })
  cantidad!: string;

  @ApiProperty()
  unidad!: string;

  @ApiProperty()
  indicaciones!: string;
}

export class RecetaImpresionDto {
  @ApiProperty({ format: 'uuid' })
  recetaId!: string;

  @ApiProperty({ enum: ['EMITIDA'] })
  estado!: 'EMITIDA';

  @ApiProperty({ example: 'RX-000045' })
  codigo!: string;

  @ApiProperty({ format: 'uuid' })
  atencionId!: string;

  @ApiProperty({ example: '2026-12-01T22:55:00-05:00' })
  emitidaEn!: string;

  @ApiProperty({ example: 30 })
  venceEnDias!: number;

  @ApiProperty({
    example: '2026-12-31',
    description: 'Después de este día Farmacia no la dispensa.',
  })
  venceEn!: string;

  @ApiProperty({ nullable: true })
  observaciones!: string | null;

  @ApiProperty({ type: [ItemRecetaVistaDto] })
  items!: ItemRecetaVistaDto[];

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

  @ApiProperty({
    example: { usuarioId: '...', nombre: 'Dra. Laura Gómez', tarjetaProfesional: 'MV-12345' },
  })
  veterinario!: { usuarioId: string; nombre: string; tarjetaProfesional: string };

  @ApiProperty({ example: 2 })
  version!: number;
}
