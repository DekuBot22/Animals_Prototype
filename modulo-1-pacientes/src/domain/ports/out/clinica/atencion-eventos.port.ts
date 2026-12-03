// Feature M1-009
import type { AtencionFinalizadaDatos } from '../../../model/clinica/atencion-finalizada';
import type { ContextoTransaccion } from '../transaccion.port';

/** Eventos de atenciones que M1 publica. Se escriben en el outbox dentro de la transacción del cambio. */
export interface AtencionEventosPort {
  /** `ATENCION_FINALIZADA` (`pacientes.atencion.finalizada`); `ocurridoEn` es el instante de la finalización. */
  atencionFinalizada(
    datos: AtencionFinalizadaDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const ATENCION_EVENTOS_PORT = Symbol('ATENCION_EVENTOS_PORT');
