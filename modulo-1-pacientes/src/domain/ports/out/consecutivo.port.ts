// Feature BASE
import type { ContextoTransaccion } from './transaccion.port';

export interface ConsecutivoPort {
  /**
   * Siguiente número del contador (una fila por clínica y tipo), bloqueado con `FOR UPDATE`
   * dentro de la misma transacción del negocio: sin huecos ni duplicados.
   */
  siguiente(clinicaId: string, tipo: string, tx: ContextoTransaccion): Promise<number>;
}

export const CONSECUTIVO_PORT = Symbol('CONSECUTIVO_PORT');

/** `FAC-000123`: prefijo + número con ceros a la izquierda. */
export function formatearConsecutivo(prefijo: string, numero: number, ancho = 6): string {
  return `${prefijo}-${String(numero).padStart(ancho, '0')}`;
}
