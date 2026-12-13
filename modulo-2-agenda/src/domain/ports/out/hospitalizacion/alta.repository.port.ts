// Feature M2-015
import type { Alta } from '../../../model/hospitalizacion/alta';
import type { Hospitalizacion } from '../../../model/hospitalizacion/hospitalizacion';
import type { TramoParaLiquidar } from '../../../model/hospitalizacion/noche-cobrable';
import type { ContextoTransaccion } from '../transaccion.port';
import type { EstanciaEnSede } from './traslado.repository.port';

export const ALTA_REPOSITORY = Symbol('ALTA_REPOSITORY');

export type EstanciaParaLiquidar = Pick<
  Hospitalizacion,
  | 'ingresoEn'
  | 'mascotaId'
  | 'mascotaNombre'
  | 'tutorId'
  | 'tutorNombre'
  | 'tutorTipoDocumento'
  | 'tutorNumeroDocumento'
> & { tramos: TramoParaLiquidar[] };

export type CierreDeEstancia = Pick<Alta, 'motivoAlta' | 'indicacionesAlta'> & {
  altaEn: Date;
  usuarioId: string;
};

export interface AltaRepositoryPort {
  leerLiquidacion(estancia: EstanciaEnSede, tx: ContextoTransaccion): Promise<EstanciaParaLiquidar>;
  cerrar(
    estancia: EstanciaEnSede,
    cierre: CierreDeEstancia,
    tx: ContextoTransaccion,
  ): Promise<void>;
}
