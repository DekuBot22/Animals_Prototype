// Feature M2-016
import type { AvisoVacuna, DatosAvisoVacuna } from '../../../model/recordatorios/aviso-vacuna';
import type { ContextoTransaccion } from '../transaccion.port';

export const AVISO_VACUNA_REPOSITORY = Symbol('AVISO_VACUNA_REPOSITORY');

type IdentidadAplicacion = Pick<DatosAvisoVacuna, 'clinicaId' | 'aplicacionId'>;
export type AplicacionParaComparar = IdentidadAplicacion &
  Pick<DatosAvisoVacuna, 'mascotaId' | 'dosisCodigo' | 'aplicadaEn'>;

export interface AvisoVacunaRepositoryPort {
  existeAplicacion(aplicacion: IdentidadAplicacion, tx: ContextoTransaccion): Promise<boolean>;
  existeAplicacionPosterior(
    aplicacion: AplicacionParaComparar,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
  reemplazarPendientes(aplicacion: AplicacionParaComparar, tx: ContextoTransaccion): Promise<void>;
  insertar(aviso: AvisoVacuna, tx: ContextoTransaccion): Promise<void>;
}
