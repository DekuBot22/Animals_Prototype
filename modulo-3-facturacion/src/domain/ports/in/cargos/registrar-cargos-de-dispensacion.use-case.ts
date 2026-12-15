// Feature M3-006
import type { DispensacionParaCobro } from '../../../model/cargos/cargo-dispensacion';
import type { ContextoTransaccion } from '../../out/transaccion.port';

export const REGISTRAR_CARGOS_DE_DISPENSACION = Symbol('REGISTRAR_CARGOS_DE_DISPENSACION');

export interface RegistrarCargosDeDispensacionUseCase {
  registrar(dispensacion: DispensacionParaCobro, tx: ContextoTransaccion): Promise<void>;
}
