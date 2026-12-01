// Feature M1-001
// Acceso a datos de la cabecera del esquema de vacunación (uno por especie). Las dosis van por
// `EsquemaDosisRepositoryPort`. Todo se filtra por `clinicaId`.
import type { CabeceraEsquema } from '../../../model/catalogos/esquema-vacunacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface CabeceraEsquemaLeida extends CabeceraEsquema {
  actualizadoEn: Date;
}

export interface EsquemaVacunacionRepositoryPort {
  buscarPorEspecie(
    clinicaId: string,
    especieId: string,
    tx?: ContextoTransaccion,
  ): Promise<CabeceraEsquemaLeida | null>;

  /** Guarda la cabecera nueva con su autor. Dos altas en carrera lanzan `VERSION_EN_CONFLICTO`. */
  crear(cabecera: CabeceraEsquema, actorId: string, tx: ContextoTransaccion): Promise<void>;

  /**
   * Guarda el nombre si la versión en la base sigue siendo la de `cabecera`; la sube en uno y deja
   * autor y hora. `false` = otra persona se adelantó.
   */
  guardar(cabecera: CabeceraEsquema, actorId: string, tx: ContextoTransaccion): Promise<boolean>;
}

export const ESQUEMA_VACUNACION_REPOSITORY_PORT = Symbol('ESQUEMA_VACUNACION_REPOSITORY_PORT');
