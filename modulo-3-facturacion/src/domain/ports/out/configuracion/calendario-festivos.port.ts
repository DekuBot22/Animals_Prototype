// Feature M3-002
import type { ContextoTransaccion } from '../transaccion.port';

export const CALENDARIO_FESTIVOS_PORT = Symbol('CALENDARIO_FESTIVOS_PORT');
export interface CalendarioFestivosPort {
  esFestivo(clinicaId: string, fechaLocal: string, tx?: ContextoTransaccion): Promise<boolean>;
}
