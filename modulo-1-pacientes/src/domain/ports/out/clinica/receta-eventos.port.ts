// Feature M1-011
import type { RecetaEmitidaDatos } from '../../../model/clinica/receta';
import type { ContextoTransaccion } from '../transaccion.port';

/** Eventos de recetas que M1 publica. Se escriben en el outbox dentro de la transacción del cambio. */
export interface RecetaEventosPort {
  /** `RECETA_EMITIDA` (`pacientes.receta.emitida`); `ocurridoEn` es el instante de la finalización. */
  recetaEmitida(
    datos: RecetaEmitidaDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const RECETA_EVENTOS_PORT = Symbol('RECETA_EVENTOS_PORT');
