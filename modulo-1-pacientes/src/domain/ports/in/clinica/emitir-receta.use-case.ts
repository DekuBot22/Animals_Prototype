// Feature M1-011
// Puerto de entrada de «Emitir receta» (extensión de M1-009): armar o reemplazar la receta en el
// borrador de la atención, quitarla y consultar la receta emitida para imprimirla. Emitirla (darle
// su consecutivo y avisar) ocurre al finalizar la atención, por los puertos de extensión de M1-009.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

/** El cuerpo de `PUT /api/atenciones/{atencionId}/receta`, sin validar. */
export interface ComandoReemplazarReceta {
  venceEnDias?: unknown;
  observaciones?: unknown;
  items?: unknown;
  /** Versión de la atención que el veterinario tiene en pantalla. */
  version: unknown;
}

export interface RecetaGuardada {
  recetaId: string;
  estado: 'BORRADOR';
  /** Versión de la receta: sube en uno cada vez que se reemplaza. */
  version: number;
}

export interface ItemRecetaVista {
  itemId: string;
  productoId: string | null;
  descripcion: string;
  cantidad: string;
  unidad: string;
  indicaciones: string;
}

/** La receta como la ve la pantalla de la atención (borrador o emitida). */
export interface RecetaVista {
  recetaId: string;
  estado: 'BORRADOR' | 'EMITIDA';
  /** Nulo en borrador. */
  codigo: string | null;
  venceEnDias: number;
  /** Nulo en borrador. */
  venceEn: string | null;
  emitidaEn: string | null;
  observaciones: string | null;
  items: ItemRecetaVista[];
  version: number;
}

/** La receta emitida para imprimir (US2): lo que lleva la hoja que recibe el tutor. */
export interface RecetaParaImprimir extends RecetaVista {
  atencionId: string;
  mascota: { mascotaId: string; nombre: string; numeroHistoria: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  veterinario: { usuarioId: string; nombre: string; tarjetaProfesional: string };
}

export interface EmitirRecetaUseCase {
  reemplazar(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoReemplazarReceta,
  ): Promise<RecetaGuardada>;
  quitar(actor: UsuarioAutenticado, atencionId: string): Promise<void>;
  obtenerParaImprimir(actor: UsuarioAutenticado, recetaId: string): Promise<RecetaParaImprimir>;
}

export const EMITIR_RECETA_USE_CASE = Symbol('EMITIR_RECETA_USE_CASE');
