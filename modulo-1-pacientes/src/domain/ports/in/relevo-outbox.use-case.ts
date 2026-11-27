// Feature BASE
export interface ResultadoCicloOutbox {
  publicados: number;
  fallidos: number;
}

export interface RelevoOutboxUseCase {
  /** Publica los eventos pendientes del outbox; un ciclo por llamada. */
  ejecutarCiclo(): Promise<ResultadoCicloOutbox>;
}

export const RELEVO_OUTBOX_USE_CASE = Symbol('RELEVO_OUTBOX_USE_CASE');
