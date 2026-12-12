// Feature M2-011
import type { CancelacionInactivacion } from '../../../model/citas/cancelacion-inactivacion';
import type { ContextoTransaccion } from '../../out/transaccion.port';

export const CANCELAR_CITAS_DE_MASCOTA_INACTIVA = Symbol('CANCELAR_CITAS_DE_MASCOTA_INACTIVA');

export interface CancelarCitasDeMascotaInactivaUseCase {
  cancelar(inactivacion: CancelacionInactivacion, tx: ContextoTransaccion): Promise<void>;
}
