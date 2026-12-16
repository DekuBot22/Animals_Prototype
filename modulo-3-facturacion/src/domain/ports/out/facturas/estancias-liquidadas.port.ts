// Feature M3-010
import type { ContextoTransaccion } from '../transaccion.port';

export const ESTANCIAS_LIQUIDADAS_PORT = Symbol('ESTANCIAS_LIQUIDADAS_PORT');

/** Dice si una hospitalización ya llegó al alta y tiene sus estancias liquidadas (M3-005). */
export interface EstanciasLiquidadasPort {
  liquidada(
    clinicaId: string,
    hospitalizacionId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
}
