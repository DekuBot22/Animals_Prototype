// Feature M4-004
// Acceso de lectura al kardex de un producto en una sede. Siempre con `clinicaId` y `sedeId`.
import type { LineaDeKardex } from '../../../model/inventario/kardex';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';

export interface FiltroDeKardex {
  /** Instante de inicio, incluido (inicio del día local `desde`). */
  desde: Date;
  /** Instante de fin, excluido (inicio del día siguiente al día local `hasta`). */
  hasta: Date;
  loteId?: string;
}

export interface KardexRepositoryPort {
  /** Orden: cuándo ocurrió, cuándo se registró, id (el más antiguo primero). */
  listar(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    filtro: FiltroDeKardex,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<LineaDeKardex>>;
}

export const KARDEX_REPOSITORY_PORT = Symbol('KARDEX_REPOSITORY_PORT');
