// Feature M1-001
// Acceso a datos de las dosis de un esquema. Todo se filtra por `clinicaId`. Las dosis no se
// borran (BR-002): las que salen del esquema quedan inactivas.
import type { DosisEsquema } from '../../../model/catalogos/esquema-vacunacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface EsquemaDosisRepositoryPort {
  /** Activas e inactivas. */
  listar(clinicaId: string, esquemaId: string, tx?: ContextoTransaccion): Promise<DosisEsquema[]>;

  /**
   * Deja las dosis del esquema como `dosis`: crea las que no existen por `id` y actualiza el resto.
   * Debe correr dentro de la misma transacción que la cabecera (NFR-001).
   */
  guardar(
    clinicaId: string,
    esquemaId: string,
    dosis: readonly DosisEsquema[],
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const ESQUEMA_DOSIS_REPOSITORY_PORT = Symbol('ESQUEMA_DOSIS_REPOSITORY_PORT');
