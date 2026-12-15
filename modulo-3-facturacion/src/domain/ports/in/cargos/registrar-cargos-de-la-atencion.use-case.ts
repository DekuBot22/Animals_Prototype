// Feature M3-004
import type { AtencionParaCobro } from '../../../model/cargos/cargo';
import type { ContextoTransaccion } from '../../out/transaccion.port';

export const REGISTRAR_CARGOS_DE_LA_ATENCION = Symbol('REGISTRAR_CARGOS_DE_LA_ATENCION');

export interface RegistrarCargosDeLaAtencionUseCase {
  registrar(atencion: AtencionParaCobro, tx: ContextoTransaccion): Promise<void>;
}
