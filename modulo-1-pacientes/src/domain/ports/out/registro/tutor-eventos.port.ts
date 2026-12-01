// Feature M1-003
import type { TutorActualizadoDatos } from '../../../model/registro/tutor-actualizado';
import type { ContextoTransaccion } from '../transaccion.port';

/** Eventos que M1-003 publica. Se escriben en el outbox dentro de la transacción del cambio. */
export interface TutorEventosPort {
  /** `TUTOR_ACTUALIZADO` (`pacientes.tutor.actualizado`); `ocurridoEn` es el instante del cambio. */
  tutorActualizado(
    datos: TutorActualizadoDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const TUTOR_EVENTOS_PORT = Symbol('TUTOR_EVENTOS_PORT');
