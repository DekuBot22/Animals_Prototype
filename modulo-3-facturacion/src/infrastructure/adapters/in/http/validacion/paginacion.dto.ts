// Feature BASE
// Query estándar de paginación: `?pagina=1&tamanoPagina=20` (máximo 100).
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  PAGINA_POR_DEFECTO,
  TAMANO_PAGINA_MAXIMO,
  TAMANO_PAGINA_POR_DEFECTO,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';

export class ConsultaPaginadaDto implements ParametrosPaginacion {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser mayor o igual que 1' })
  pagina: number = PAGINA_POR_DEFECTO;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser mayor o igual que 1' })
  @Max(TAMANO_PAGINA_MAXIMO, { message: `Debe ser menor o igual que ${TAMANO_PAGINA_MAXIMO}` })
  tamanoPagina: number = TAMANO_PAGINA_POR_DEFECTO;
}
