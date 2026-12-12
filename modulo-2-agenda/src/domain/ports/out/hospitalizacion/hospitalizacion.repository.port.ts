// Feature M2-012
import type { Hospitalizacion } from '../../../model/hospitalizacion/hospitalizacion';
import type { ContextoTransaccion } from '../transaccion.port';

export const HOSPITALIZACION_REPOSITORY = Symbol('HOSPITALIZACION_REPOSITORY');

export interface HospitalizacionRepositoryPort {
  existeActiva(clinicaId: string, mascotaId: string, tx: ContextoTransaccion): Promise<boolean>;
  insertar(hospitalizacion: Hospitalizacion, tx: ContextoTransaccion): Promise<string>;
}
