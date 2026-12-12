// Feature M2-012
import type { Tramo } from '../../../model/hospitalizacion/tramo';
import type { ContextoTransaccion } from '../transaccion.port';

export const TRAMO_HOSPITALIZACION_REPOSITORY = Symbol('TRAMO_HOSPITALIZACION_REPOSITORY');

export interface TramoHospitalizacionRepositoryPort {
  insertar(tramo: Tramo, tx: ContextoTransaccion): Promise<string>;
}
