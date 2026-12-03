// Feature M1-011
// Acceso a datos de las recetas (tabla `receta`, sin sus ítems). Siempre por `clinicaId`. Una receta
// EMITIDA no se escribe ni se borra (FR-004): `guardarBorrador`, `emitir` y `eliminarBorrador` solo
// actúan sobre un BORRADOR.
import type { Receta } from '../../../model/clinica/receta';
import type { ContextoTransaccion } from '../transaccion.port';

export interface RecetaRepositoryPort {
  /** La receta de una atención (una atención tiene como máximo una), sin ítems. */
  buscarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<Receta | null>;

  buscar(clinicaId: string, recetaId: string, tx?: ContextoTransaccion): Promise<Receta | null>;

  /** Dos recetas de la misma atención (también en una carrera, por el índice único) lanzan `VERSION_EN_CONFLICTO`. */
  crear(receta: Receta, creadoPor: string, tx: ContextoTransaccion): Promise<void>;

  /**
   * Guarda vencimiento, observaciones y tarjeta si la versión en la base sigue siendo la de `receta`
   * y la receta sigue en BORRADOR, y sube la versión en uno. `false` = otra persona la cambió.
   */
  guardarBorrador(
    receta: Receta,
    actualizadoPor: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;

  /**
   * FR-003: marca la receta EMITIDA con su consecutivo, instante y vencimiento si sigue en BORRADOR
   * con la versión de `receta`; sube la versión. `false` = ya no era un borrador o cambió.
   */
  emitir(receta: Receta, actualizadoPor: string, tx: ContextoTransaccion): Promise<boolean>;

  /** Quita la receta BORRADOR de la atención con sus ítems. `false` = no había. */
  eliminarBorrador(
    clinicaId: string,
    atencionId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
}

export const RECETA_REPOSITORY_PORT = Symbol('RECETA_REPOSITORY_PORT');
