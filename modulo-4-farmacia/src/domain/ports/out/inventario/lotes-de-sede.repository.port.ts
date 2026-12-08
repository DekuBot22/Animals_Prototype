// Feature M4-006
// Acceso de lectura a los lotes de una sede para la consulta de productos y existencias. A diferencia
// de la consulta de existencias de M4-004, trae también los lotes en 0 (el contrato los incluye al
// final). Siempre con `clinicaId` y `sedeId`; solo lee.
import type { Lote } from '../../../model/inventario/lote';

export interface LotesDeSedeRepositoryPort {
  /** Todos los lotes de esos productos en la sede (vencidos y en 0 incluidos), por producto. */
  listarDe(
    clinicaId: string,
    sedeId: string,
    productoIds: readonly string[],
  ): Promise<Map<string, Lote[]>>;
}

export const LOTES_DE_SEDE_REPOSITORY_PORT = Symbol('LOTES_DE_SEDE_REPOSITORY_PORT');
