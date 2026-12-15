// Feature M3-004
import type { Cargo } from '../../../model/cargos/cargo';
import type { ContextoTransaccion } from '../transaccion.port';

export const CARGO_REPOSITORY = Symbol('CARGO_REPOSITORY');

export interface CargoRepositoryPort {
  /** Inserta el lote ordenado sin modificar las líneas que ya existen en la clínica. */
  insertar(cargos: readonly Cargo[], tx: ContextoTransaccion): Promise<void>;
}
