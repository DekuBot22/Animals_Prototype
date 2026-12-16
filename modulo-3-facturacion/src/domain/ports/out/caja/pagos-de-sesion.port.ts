// Feature M3-011
import type { PagoDeSesion, TotalesPorMedio } from '../../../model/caja/sesion-caja';
import type { ContextoTransaccion } from '../transaccion.port';

export const PAGOS_DE_SESION_PORT = Symbol('PAGOS_DE_SESION_PORT');
export interface ResumenDePagos {
  pagos: PagoDeSesion[];
  totalesPorMedio: TotalesPorMedio;
}
export interface PagosDeSesionPort {
  resumen(
    clinicaId: string,
    sesionCajaId: string,
    tx?: ContextoTransaccion,
  ): Promise<ResumenDePagos>;
}
