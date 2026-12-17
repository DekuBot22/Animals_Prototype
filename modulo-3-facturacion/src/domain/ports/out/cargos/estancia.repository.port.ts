// Feature M3-005
import type { CargoEstancia, EstanciaLiquidada } from '../../../model/cargos/estancia-liquidada';
import type { ContextoTransaccion } from '../transaccion.port';

export const ESTANCIA_REPOSITORY = Symbol('ESTANCIA_REPOSITORY');

export interface EstanciaRepositoryPort {
  /** Devuelve false si la clínica ya liquidó la hospitalización. */
  insertar(estancia: EstanciaLiquidada, tx: ContextoTransaccion): Promise<boolean>;
}

// El mismo adaptador de CARGO_REPOSITORY recibe aquí solo líneas de estancia.
export interface CargosEstanciaPort {
  insertar(cargos: readonly CargoEstancia[], tx: ContextoTransaccion): Promise<void>;
}
