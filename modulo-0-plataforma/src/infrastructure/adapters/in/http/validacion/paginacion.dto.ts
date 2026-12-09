// Feature BASE
// Query estándar de paginación: `?pagina=1&tamanoPagina=20` (máximo 100).
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  PAGINA_POR_DEFECTO,
  TAMANO_PAGINA_MAXIMO,
  TAMANO_PAGINA_POR_DEFECTO,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';

const MINIMO_PAGINACION = 1;

export class ConsultaPaginadaDto implements ParametrosPaginacion {
  @ApiPropertyOptional({
    type: 'integer',
    default: PAGINA_POR_DEFECTO,
    minimum: MINIMO_PAGINACION,
    description: 'Número de página',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(MINIMO_PAGINACION, { message: 'Debe ser mayor o igual que 1' })
  pagina: number = PAGINA_POR_DEFECTO;

  @ApiPropertyOptional({
    type: 'integer',
    default: TAMANO_PAGINA_POR_DEFECTO,
    minimum: MINIMO_PAGINACION,
    maximum: TAMANO_PAGINA_MAXIMO,
    description: 'Cantidad de elementos por página',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(MINIMO_PAGINACION, { message: 'Debe ser mayor o igual que 1' })
  @Max(TAMANO_PAGINA_MAXIMO, { message: `Debe ser menor o igual que ${TAMANO_PAGINA_MAXIMO}` })
  tamanoPagina: number = TAMANO_PAGINA_POR_DEFECTO;
}
