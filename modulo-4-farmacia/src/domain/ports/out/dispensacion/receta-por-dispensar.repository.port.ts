// Feature M4-008
// Acceso a datos de `receta_por_dispensar`. Todo se filtra por `clinicaId`. La clave natural de la
// idempotencia es el `recetaId` (la PK de la tabla): insertar es «si no existe».
import type { RecetaDispensar } from '../../../model/dispensacion/receta-dispensar';
import type { ContextoTransaccion } from '../transaccion.port';

export interface RecetaPorDispensarRepositoryPort {
  /** ¿Existe la receta en esa clínica? Una receta de otra clínica no existe para quien pregunta. */
  existe(clinicaId: string, recetaId: string, tx?: ContextoTransaccion): Promise<boolean>;

  /**
   * Inserta la receta (sin sus ítems) si el `recetaId` no existe: `true` si la creó, `false` si ya
   * estaba (reenvío, también cuando dos avisos con distinto `eventoId` llegan a la vez). No falla por
   * duplicado.
   */
  insertarSiNoExiste(receta: RecetaDispensar, tx?: ContextoTransaccion): Promise<boolean>;
}

export const RECETA_POR_DISPENSAR_REPOSITORY_PORT = Symbol('RECETA_POR_DISPENSAR_REPOSITORY_PORT');
