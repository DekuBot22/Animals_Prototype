// Feature M1-010
// Cuerpos y respuestas HTTP de «Registrar servicios e insumos aplicados» (también documentan
// Swagger). El validador global rechaza los campos que no existen (400 DATOS_INVALIDOS). Aquí solo se
// exige que vengan los obligatorios; los tipos y las reglas son del dominio (`insumo-aplicado.ts`),
// que los reúne todos en `detalles`, como M1-009.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsOptional } from 'class-validator';

export class AgregarServicioDto {
  @ApiProperty({ format: 'uuid', description: 'Servicio activo del catálogo (M1-002 / M1-007).' })
  @IsDefined()
  servicioId!: unknown;

  @ApiProperty({
    example: 1,
    description:
      'Entero de 1 a 99999999; con el precio, el total de la línea no pasa de 9999999999.99.',
  })
  @IsDefined()
  cantidad!: unknown;
}

export class AgregarInsumoDto {
  @ApiProperty({ format: 'uuid', description: 'Producto de Farmacia (M4).' })
  @IsDefined()
  productoId!: unknown;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Obligatorio si el producto maneja lote: lote del producto en la sede activa, no vencido (según Farmacia). Si el producto no maneja lote, se omite o va null (con un lote es DATOS_INVALIDOS).',
  })
  @IsOptional()
  loteId?: unknown;

  @ApiProperty({
    example: '1',
    description:
      'Texto decimal mayor que 0 con hasta 2 decimales, hasta 99999999.99. El precio unitario de Farmacia y el total de la línea tienen un máximo de 9999999999.99 cada uno.',
  })
  @IsDefined()
  cantidad!: unknown;

  @ApiPropertyOptional({
    example: 'RABIA',
    description:
      'Obligatoria si el producto es una vacuna: código de una dosis activa del esquema de la especie de la mascota. No se admite en otros productos.',
  })
  @IsOptional()
  dosisCodigo?: unknown;

  @ApiPropertyOptional({
    example: '2027-12-01',
    description:
      'Solo vacunas. Si se omite, se propone la fecha de hoy más el intervalo de la dosis; si se indica, debe ser posterior a hoy.',
  })
  @IsOptional()
  proximaDosisFecha?: unknown;
}

export class ServicioAgregadoDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Identificador estable de la línea (clave de idempotencia para M3 y M4).',
  })
  lineaId!: string;
}

export class InsumoAgregadoDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Identificador estable de la línea (clave de idempotencia para M3 y M4).',
  })
  lineaId!: string;

  @ApiPropertyOptional({
    type: [String],
    enum: ['EXISTENCIA_INSUFICIENTE'],
    description:
      'Solo si hay alguna. `EXISTENCIA_INSUFICIENTE`: el lote informa menos de lo que se registra; se acepta igual (el hecho físico ocurrió y Farmacia generará la alerta).',
  })
  advertencias?: string[];

  @ApiPropertyOptional({
    example: '2027-12-01',
    nullable: true,
    description:
      'Solo en una vacuna: la próxima dosis propuesta o la indicada (nula si el esquema no prevé otra dosis).',
  })
  proximaDosisFecha?: string | null;
}
