// Feature M1-010
import type { VacunaAplicadaDatos } from '../../../model/clinica/vacuna-aplicada';
import type { ContextoTransaccion } from '../transaccion.port';

/** Eventos de vacunas que M1 publica. Se escriben en el outbox dentro de la transacción del cambio. */
export interface VacunaAplicadaEventosPort {
  /** `VACUNA_APLICADA` (`pacientes.vacuna.aplicada`); `ocurridoEn` es el instante de la finalización. */
  vacunaAplicada(
    datos: VacunaAplicadaDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const VACUNA_APLICADA_EVENTOS_PORT = Symbol('VACUNA_APLICADA_EVENTOS_PORT');
