// Feature M4-009
// Acceso a datos de `dispensacion`. Todo se filtra por `clinicaId`. Una dispensación no se edita ni se
// borra: el puerto solo ofrece `crear`.
import type { Dispensacion } from '../../../model/dispensacion/dispensacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface DispensacionRepositoryPort {
  crear(dispensacion: Dispensacion, tx: ContextoTransaccion): Promise<void>;
}

export const DISPENSACION_REPOSITORY_PORT = Symbol('DISPENSACION_REPOSITORY_PORT');
