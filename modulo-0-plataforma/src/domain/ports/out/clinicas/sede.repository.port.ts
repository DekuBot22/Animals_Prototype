// Feature M0-003
// Acceso a datos de las sedes de una clínica. Todo se filtra por `clinicaId`: una sede de otra
// clínica no existe para quien pregunta (NFR-001).
import type { Sede } from '../../../model/clinicas/sede';
import type { ContextoTransaccion } from '../transaccion.port';

export interface SedeLeida {
  sede: Sede;
  creadoEn: Date;
  actualizadoEn: Date;
}

export interface SedeRepositoryPort {
  /** Todas las sedes de la clínica, activas e inactivas, por nombre. */
  listar(clinicaId: string, tx?: ContextoTransaccion): Promise<SedeLeida[]>;

  buscar(clinicaId: string, sedeId: string, tx?: ContextoTransaccion): Promise<SedeLeida | null>;

  /**
   * Guarda la sede nueva (autor en `creado_por` y `actualizado_por`, FR-005). Si la base rechaza
   * un nombre repetido (carrera entre dos altas), lanza `SEDE_DUPLICADA`.
   */
  crear(sede: Sede, actorId: string, tx: ContextoTransaccion): Promise<void>;

  /**
   * Guarda nombre y contacto si la versión en la base sigue siendo la de `sede`; la sube en uno y
   * deja autor y hora de la base (FR-005). `false` = otra persona la modificó antes. Un nombre
   * repetido que rechaza la base lanza `SEDE_DUPLICADA`.
   */
  guardarDatos(sede: Sede, actorId: string, tx: ContextoTransaccion): Promise<boolean>;

  /** Igual que `guardarDatos`, para el estado activa/inactiva. */
  guardarEstado(sede: Sede, actorId: string, tx: ContextoTransaccion): Promise<boolean>;

  /**
   * FR-003: cuántos usuarios activos de la clínica quedarían sin ninguna sede activa si se
   * desactivara `sedeId` (tienen esa sede y ninguna otra activa).
   */
  contarUsuariosQueQuedanSinSedes(
    clinicaId: string,
    sedeId: string,
    tx: ContextoTransaccion,
  ): Promise<number>;
}

export const SEDE_REPOSITORY_PORT = Symbol('SEDE_REPOSITORY_PORT');
