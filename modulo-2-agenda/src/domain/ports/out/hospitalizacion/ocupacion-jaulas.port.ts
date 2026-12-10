// Feature M2-002
import type { ContextoTransaccion } from '../transaccion.port';

export interface OcupacionJaulasPort {
  /** Devuelve los identificadores ocupados del conjunto solicitado en la sede. */
  listarOcupadas(
    clinicaId: string,
    sedeId: string,
    jaulaIds: readonly string[],
    tx?: ContextoTransaccion,
  ): Promise<ReadonlySet<string>>;
}

export const OCUPACION_JAULAS_PORT = Symbol('OCUPACION_JAULAS_PORT');
