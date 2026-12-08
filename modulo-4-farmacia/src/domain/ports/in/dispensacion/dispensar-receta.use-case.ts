// Feature M4-009
// Caso de uso «Dispensar receta» (US1, FR-001 a FR-005): listar las recetas por dispensar, ver una con
// los lotes sugeridos (FEFO) y registrar la entrega. Recibe el actor y la sede; la clínica sale siempre
// del token.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { Pagina } from '../../../model/shared/paginacion';
import type { EstadoDeReceta } from '../../../model/dispensacion/receta-dispensar';

export interface ConsultaDeRecetas {
  q?: unknown;
  estado?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface RecetaPendienteVista {
  recetaId: string;
  codigo: string;
  estado: EstadoDeReceta;
  mascotaNombre: string;
  tutorNombre: string;
  tutorTipoDocumento: string;
  tutorNumeroDocumento: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  emitidaEn: string;
  /** `AAAA-MM-DD`. */
  venceEn: string;
  itemsPorDispensar: number;
  itemsCompraAfuera: number;
}

export interface LoteSugeridoVista {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`. */
  fechaVencimiento: string;
  /** Lo que se sugiere sacar de este lote (FEFO). */
  cantidad: string;
  /** Existencia del lote al consultar. */
  existencia: string;
}

/** Lote vigente de la sede con existencia 0 o negativa: se puede entregar de él, con advertencia. */
export interface LoteSinExistenciaVista {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`. */
  fechaVencimiento: string;
  /** Existencia del lote al consultar (0.00 o negativa). */
  existencia: string;
}

export interface ItemDeRecetaVista {
  /** El `itemId` de M1 (no la clave interna de M4). */
  itemId: string;
  descripcion: string;
  unidad: string;
  indicaciones: string;
  cantidadPrescrita: string;
  cantidadDispensada: string;
  pendiente: string;
  dispensable: boolean;
  seCompraAfuera: boolean;
  productoId: string | null;
  /** Nulo si el ítem no es dispensable. Si es `false`, se entrega sin elegir lote. */
  manejaLote: boolean | null;
  lotesSugeridos: LoteSugeridoVista[];
  /**
   * Después de los sugeridos: lotes vigentes de la sede con existencia 0 o negativa (nunca vencidos ni
   * el técnico), en orden FEFO. No entran en la sugerencia automática de cantidades.
   */
  lotesSinExistencia: LoteSinExistenciaVista[];
  /** Lo pendiente que los lotes vigentes de la sede no alcanzan a cubrir. */
  sinCubrir: string;
}

export interface RecetaDetalleVista {
  receta: {
    recetaId: string;
    codigo: string;
    estado: EstadoDeReceta;
    emitidaEn: string;
    venceEn: string;
    vencida: boolean;
    mascota: { mascotaId: string; nombre: string; especieCodigo: string };
    tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
    veterinario: { nombre: string; tarjetaProfesional: string };
  };
  items: ItemDeRecetaVista[];
}

export interface ComandoDeDispensacion {
  items?: unknown;
}

export interface AdvertenciaDeDispensacion {
  /** El `itemId` de M1 de la línea. */
  itemId: string;
  /** Nulo si el producto no maneja lote. */
  loteId: string | null;
  codigo: 'EXISTENCIA_INSUFICIENTE';
}

export interface DispensacionRegistrada {
  dispensacionId: string;
  estadoReceta: EstadoDeReceta;
  advertencias: AdvertenciaDeDispensacion[];
}

export interface DispensarRecetaUseCase {
  /** `DATOS_INVALIDOS` si `estado` o la paginación no cumplen. Solo «Pendiente» y «Parcial» no vencidas. */
  listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeRecetas,
  ): Promise<Pagina<RecetaPendienteVista>>;

  /** `RECETA_NO_ENCONTRADA`. */
  detalle(actor: UsuarioAutenticado, sedeId: string, recetaId: string): Promise<RecetaDetalleVista>;

  /**
   * Registra la entrega: todo o nada. Errores: `DATOS_INVALIDOS`, `CANTIDAD_INVALIDA`,
   * `RECETA_NO_ENCONTRADA`, `RECETA_COMPLETA`, `RECETA_VENCIDA`, `ITEM_NO_ENCONTRADO`,
   * `ITEM_NO_DISPENSABLE`, `CANTIDAD_EXCEDE_PENDIENTE`, `LOTE_NO_VALIDO`.
   */
  dispensar(
    actor: UsuarioAutenticado,
    sedeId: string,
    recetaId: string,
    comando: ComandoDeDispensacion,
  ): Promise<DispensacionRegistrada>;
}

export const DISPENSAR_RECETA_USE_CASE = Symbol('DISPENSAR_RECETA_USE_CASE');
