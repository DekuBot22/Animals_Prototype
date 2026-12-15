// Feature M3-002
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, IsIn, IsInt, ValidateIf, ValidateBy } from 'class-validator';
import {
  CATEGORIAS_SERVICIO,
  type CategoriaServicio,
} from '../../../../../domain/model/configuracion/regla-recargo';
import { esFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';

// El dominio valida el cuerpo en conjunto con el tipo de la ruta.
export class GuardarRecargoDto {
  @ApiProperty({
    example: '30.00',
    description: 'Texto decimal de 0 a 100 con máximo dos decimales.',
  })
  @Allow()
  porcentaje!: string;
  @ApiProperty({ example: true }) @Allow() activa!: boolean;
  @ApiProperty({
    enum: CATEGORIAS_SERVICIO,
    isArray: true,
    minItems: 1,
    uniqueItems: true,
    example: ['CONSULTA', 'URGENCIA'],
  })
  @Allow()
  categoriasServicio!: CategoriaServicio[];
  @ApiPropertyOptional({ example: '19:00', description: 'Obligatoria solo para NOCTURNO.' })
  @Allow()
  horaInicio?: string;
  @ApiPropertyOptional({ example: '07:00', description: 'Obligatoria solo para NOCTURNO.' })
  @Allow()
  horaFin?: string;
  @ApiPropertyOptional({ description: 'Obligatorio solo para FESTIVO.' })
  @Allow()
  incluyeDomingos?: boolean;
  @ApiPropertyOptional({
    type: 'integer',
    description: 'Omita al crear. Obligatoria al actualizar.',
  })
  @ValidateIf((_objeto, valor: unknown) => valor !== undefined)
  @IsInt({ message: 'Ingrese un número entero.' })
  version?: number;
}

export class SimularRecargoDto {
  @ApiProperty({ format: 'date-time', example: '2026-12-22T06:30:00-05:00' })
  @ValidateBy({
    name: 'fechaConOffset',
    validator: {
      validate: esFechaHoraConOffset,
      defaultMessage: () => 'Ingrese una fecha y hora con desplazamiento horario.',
    },
  })
  fechaHora!: string;
  @ApiProperty({ enum: CATEGORIAS_SERVICIO, example: 'CONSULTA' })
  @IsIn(CATEGORIAS_SERVICIO, { message: 'Seleccione una categoría de servicio válida.' })
  categoriaServicio!: CategoriaServicio;
}
