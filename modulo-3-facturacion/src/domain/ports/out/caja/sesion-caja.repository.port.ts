// Feature M3-011
import type { AperturaCaja, Arqueo, SesionCaja } from '../../../model/caja/sesion-caja';
import type { ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export const SESION_CAJA_REPOSITORY = Symbol('SESION_CAJA_REPOSITORY');
export interface FiltroSesiones {
  desde?: Date;
  hastaExclusivo?: Date;
  sedeId?: string;
  cajeroId?: string;
}
export interface SesionCajaRepositoryPort {
  abrir(datos: AperturaCaja): Promise<Pick<SesionCaja, 'sesionCajaId' | 'abiertaEn'> | null>;
  actual(clinicaId: string, cajeroId: string): Promise<SesionCaja | null>;
  bloquear(clinicaId: string, id: string, tx: ContextoTransaccion): Promise<SesionCaja | null>;
  cerrar(
    clinicaId: string,
    id: string,
    arqueo: Arqueo,
    observaciones: string | null,
    tx: ContextoTransaccion,
  ): Promise<void>;
  listar(
    clinicaId: string,
    filtro: FiltroSesiones,
    pagina: ParametrosPaginacion,
  ): Promise<{ items: SesionCaja[]; total: number }>;
}
