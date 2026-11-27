// Feature BASE
import type { ContextoTransaccion } from './transaccion.port';

export type EstadoEventoProcesado = 'PROCESADO' | 'RECHAZADO' | 'REVISION_MANUAL';

export interface RegistroEventoProcesado {
  eventoId: string;
  tipoEvento: string;
  cola: string;
  estado: EstadoEventoProcesado;
  codigoError?: string;
  motivo?: string;
}

export interface EventoProcesadoPort {
  /**
   * Reclama el `eventoId` dentro de la transacción del efecto (inbox). Devuelve `false` si ya
   * estaba `PROCESADO` o `RECHAZADO` (duplicado: no se repite el efecto). Un evento en
   * `REVISION_MANUAL` se puede reprocesar.
   */
  reclamar(
    evento: { eventoId: string; tipoEvento: string },
    cola: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
  /** Registra `RECHAZADO` o `REVISION_MANUAL` (nunca pisa un `PROCESADO`). */
  registrarEstado(registro: RegistroEventoProcesado): Promise<void>;
}

export const EVENTO_PROCESADO_PORT = Symbol('EVENTO_PROCESADO_PORT');
