// Feature M3-001
import type {
  ConfiguracionFiscal,
  DatosEmisor,
} from '../../../model/configuracion/configuracion-fiscal';
import type { ContextoTransaccion } from '../transaccion.port';

export interface CambioFiscal {
  clinicaId: string;
  usuarioId: string;
}

export interface ConfiguracionFiscalRepositoryPort {
  buscar(clinicaId: string, tx?: ContextoTransaccion): Promise<ConfiguracionFiscal | null>;
  crear(cambio: CambioFiscal, datos: DatosEmisor, tx: ContextoTransaccion): Promise<boolean>;
  actualizar(
    cambio: CambioFiscal,
    datos: DatosEmisor,
    version: number,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
}

export const CONFIGURACION_FISCAL_REPOSITORY = Symbol('CONFIGURACION_FISCAL_REPOSITORY');
