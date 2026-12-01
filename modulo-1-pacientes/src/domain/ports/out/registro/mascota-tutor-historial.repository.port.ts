// Feature M1-004
// Acceso a datos del historial de cambios de tutor. Solo se agrega y se lee: nada se edita ni se borra.
import type { HistorialTutor } from '../../../model/registro/historial-tutor';
import type { ContextoTransaccion } from '../transaccion.port';

export interface MascotaTutorHistorialRepositoryPort {
  agregar(historial: HistorialTutor, tx?: ContextoTransaccion): Promise<void>;

  /** Los cambios de tutor de la mascota, del más reciente al más antiguo. */
  listarPorMascota(
    clinicaId: string,
    mascotaId: string,
    tx?: ContextoTransaccion,
  ): Promise<HistorialTutor[]>;
}

export const MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT = Symbol(
  'MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT',
);
