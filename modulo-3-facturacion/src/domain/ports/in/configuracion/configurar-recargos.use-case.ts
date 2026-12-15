// Feature M3-002
import type {
  CategoriaServicio,
  DatosRegla,
  ReglaGuardada,
  TipoRecargo,
} from '../../../model/configuracion/regla-recargo';

export const CONFIGURAR_RECARGOS = Symbol('CONFIGURAR_RECARGOS');
export interface ConfigurarRecargosUseCase {
  listar(): Promise<{ items: ReglaGuardada[] }>;
  guardar(tipo: TipoRecargo, datos: DatosRegla, version?: number): Promise<ReglaGuardada>;
  simular(
    categoriaServicio: CategoriaServicio,
    instante: Date,
  ): Promise<{ tipo: TipoRecargo | null; porcentaje: string }>;
}
