// Feature M1-010
// Feature M1-015
// Acceso a datos de las vacunas aplicadas (tabla `vacuna_aplicada`). Siempre por `clinicaId`. Solo se
// agregan, al finalizar la atención y dentro de su transacción; nada se edita ni se borra. M1-013
// (historia) y M1-015 (carnet) las leen desde su propio puerto.
import type { VacunaAplicada } from '../../../model/clinica/vacuna-aplicada';
import type { ContextoTransaccion } from '../transaccion.port';

export interface VacunaAplicadaRepositoryPort {
  /** Una línea de insumo solo da una vacuna aplicada (índice único con `clinica_id`). */
  agregar(vacuna: VacunaAplicada, tx: ContextoTransaccion): Promise<void>;

  /** Las vacunas aplicadas en una atención, en el orden en que se crearon. */
  listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<VacunaAplicada[]>;

  /**
   * M1-015 (carnet): todas las vacunas aplicadas de la mascota, de la más antigua a la más reciente
   * (`aplicadaEn`, luego `id`). Siempre filtra por `clinicaId`.
   */
  listarPorMascota(clinicaId: string, mascotaId: string): Promise<VacunaAplicada[]>;
}

export const VACUNA_APLICADA_REPOSITORY_PORT = Symbol('VACUNA_APLICADA_REPOSITORY_PORT');
