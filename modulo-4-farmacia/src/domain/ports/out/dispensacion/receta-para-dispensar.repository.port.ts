// Feature M4-009
// Lectura y actualización de las recetas por dispensar que guardó M4-008 (`receta_por_dispensar` y
// `receta_item_por_dispensar`). Todo se filtra por `clinicaId`: una receta de otra clínica no existe para
// quien pregunta. M4-008 es el único que crea recetas; M4-009 solo las lee, las bloquea mientras entrega
// y actualiza lo dispensado, lo pendiente y el estado.
import type { EstadoDeReceta, RecetaDispensar } from '../../../model/dispensacion/receta-dispensar';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface FiltroDeRecetas {
  /** Texto en el código, el nombre de la mascota o el documento del tutor (sin distinguir mayúsculas). */
  q?: string;
  /** Solo se listan las recetas por dispensar: «Pendiente» o «Parcial». Sin filtro, las dos. */
  estado?: Extract<EstadoDeReceta, 'PENDIENTE' | 'PARCIAL'>;
  /** Día local de la clínica (`YYYY-MM-DD`): solo recetas que no vencen antes de ese día. */
  noVencidasAl: string;
}

export interface ResumenDeReceta {
  recetaId: string;
  codigo: string;
  estado: EstadoDeReceta;
  mascotaNombre: string;
  tutorNombre: string;
  tutorTipoDocumento: string;
  tutorNumeroDocumento: string;
  emitidaEn: Date;
  /** `YYYY-MM-DD`. */
  venceEn: string;
  /** Ítems dispensables con algo pendiente. */
  itemsPorDispensar: number;
  /** Ítems «se compra afuera» (no se dispensan en la farmacia). */
  itemsCompraAfuera: number;
}

export interface EntregaDeItem {
  /** PK de `receta_item_por_dispensar` (no el `itemId` de M1). */
  itemId: string;
  /** Texto decimal > 0 con 2 decimales. */
  cantidad: string;
}

export interface RecetaParaDispensarRepositoryPort {
  /** Más antiguas primero (las que vencen antes), luego por código. */
  listar(
    clinicaId: string,
    filtro: FiltroDeRecetas,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ResumenDeReceta>>;

  /** La receta con sus ítems, sin bloquearla (lectura de la pantalla). */
  buscar(clinicaId: string, recetaId: string): Promise<RecetaDispensar | null>;

  /**
   * Toma la receta bloqueada hasta que termine la transacción (`SELECT ... FOR UPDATE`): otra entrega de
   * la misma receta espera aquí, y la lectura de los ítems que sigue ya ve lo que esa otra entrega dejó
   * pendiente. Así dos auxiliares no entregan lo mismo dos veces. Devuelve la receta con sus ítems
   * actualizados; `null` si no existe en esa clínica. Debe llamarse dentro de una transacción y antes de
   * validar lo pendiente.
   */
  bloquear(
    clinicaId: string,
    recetaId: string,
    tx: ContextoTransaccion,
  ): Promise<RecetaDispensar | null>;

  /**
   * Suma cada entrega a `cantidad_dispensada`, la resta de `cantidad_pendiente` y deja la receta en
   * `estado`. Debe llamarse con la receta bloqueada.
   */
  registrarEntrega(
    clinicaId: string,
    recetaId: string,
    entregas: readonly EntregaDeItem[],
    estado: EstadoDeReceta,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const RECETA_PARA_DISPENSAR_REPOSITORY_PORT = Symbol(
  'RECETA_PARA_DISPENSAR_REPOSITORY_PORT',
);
