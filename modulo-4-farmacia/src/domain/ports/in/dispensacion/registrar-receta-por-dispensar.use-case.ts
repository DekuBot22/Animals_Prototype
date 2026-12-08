// Feature M4-008
// Caso de uso «Registrar receta por dispensar»: reacciona a `RECETA_EMITIDA`. Lo llama el consumidor
// dentro de la transacción del inbox (`evento_procesado`), por eso recibe `tx`.
import type { ContextoTransaccion } from '../../out/transaccion.port';

export interface ResultadoDeRegistroDeReceta {
  recetaId: string;
  /** `true` si ya estaba guardada (reenvío): no se duplica ni ella ni sus ítems. */
  yaRegistrada: boolean;
  /** Ítems guardados ahora (0 en un reenvío). */
  items: number;
  /** De ellos, cuántos quedaron «se compra afuera». */
  seCompranAfuera: number;
}

export interface RegistrarRecetaPorDispensarUseCase {
  /**
   * `datos` es el campo `datos` de `RECETA_EMITIDA`. Errores: `DATOS_INVALIDOS` (forma del aviso) y
   * `RECETA_EN_CONFLICTO` (el `recetaId` es de otra clínica); ninguno guarda nada. Un producto que no
   * está en el catálogo NO es un error.
   */
  registrar(
    clinicaId: string,
    datos: unknown,
    tx: ContextoTransaccion,
  ): Promise<ResultadoDeRegistroDeReceta>;
}

export const REGISTRAR_RECETA_POR_DISPENSAR_USE_CASE = Symbol(
  'REGISTRAR_RECETA_POR_DISPENSAR_USE_CASE',
);
