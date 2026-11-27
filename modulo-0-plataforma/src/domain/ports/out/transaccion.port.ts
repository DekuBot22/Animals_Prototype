// Feature BASE
/** Manija opaca de una transacción; solo los adaptadores de persistencia saben qué hay dentro. */
export interface ContextoTransaccion {
  readonly __tipo: 'ContextoTransaccion';
}

export interface OpcionesTransaccion {
  /** Tiempo máximo de la transacción (ms). */
  timeoutMs?: number;
}

export interface TransaccionPort {
  ejecutar<T>(
    trabajo: (tx: ContextoTransaccion) => Promise<T>,
    opciones?: OpcionesTransaccion,
  ): Promise<T>;
}

export const TRANSACCION_PORT = Symbol('TRANSACCION_PORT');
