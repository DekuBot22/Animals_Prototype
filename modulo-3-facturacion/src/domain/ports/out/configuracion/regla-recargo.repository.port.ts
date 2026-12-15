// Feature M3-002
import type { ReglaGuardada, ReglaRecargo } from '../../../model/configuracion/regla-recargo';
import type { ContextoTransaccion } from '../transaccion.port';
import type { CambioFiscal } from './configuracion-fiscal.repository.port';

export const REGLA_RECARGO_REPOSITORY = Symbol('REGLA_RECARGO_REPOSITORY');
export interface ReglaRecargoRepositoryPort {
  listar(clinicaId: string, tx?: ContextoTransaccion): Promise<ReglaGuardada[]>;
  crear(cambio: CambioFiscal, regla: ReglaRecargo, tx: ContextoTransaccion): Promise<boolean>;
  actualizar(
    cambio: CambioFiscal,
    regla: ReglaRecargo,
    version: number,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
}
