// Feature M2-011
import type { IdentidadMascota } from '../../../model/citas/cancelacion-inactivacion';
import type { ContextoTransaccion } from '../transaccion.port';

export const BLOQUEOS_AGENDA = Symbol('BLOQUEOS_AGENDA');

export interface BloqueosAgendaPort {
  bloquearMascota(mascota: IdentidadMascota, tx: ContextoTransaccion): Promise<void>;
  bloquearVeterinario(
    clinicaId: string,
    veterinarioId: string,
    tx: ContextoTransaccion,
  ): Promise<void>;
}
