// Feature M2-011
import type {
  CancelacionInactivacion,
  IdentidadMascota,
} from '../../../model/citas/cancelacion-inactivacion';
import type { ContextoTransaccion } from '../transaccion.port';

export const MASCOTA_INACTIVADA_REPOSITORY = Symbol('MASCOTA_INACTIVADA_REPOSITORY');

interface CitaCancelableBloqueada {
  id: string;
  version: number;
  actualizadoPor: string;
}

export interface MascotaInactivadaRepositoryPort {
  bloquearCitas(
    mascota: IdentidadMascota,
    tx: ContextoTransaccion,
  ): Promise<CitaCancelableBloqueada[]>;
  registrar(
    inactivacion: CancelacionInactivacion,
    ahora: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
  existe(mascota: IdentidadMascota, tx: ContextoTransaccion): Promise<boolean>;
  cancelarAvisos(mascota: IdentidadMascota, ahora: Date, tx: ContextoTransaccion): Promise<void>;
  marcarHospitalizacion(
    inactivacion: CancelacionInactivacion,
    ahora: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}
