// Feature M4-011
// Feature M4-012
// Acceso de lectura a los datos de las alertas de una sede. Filtra en la base (NFR-001): no trae el
// catálogo entero. Devuelve CANDIDATOS: la regla de cada alerta es del dominio (`alerta.ts`), que
// vuelve a clasificar lo que reciba. Siempre con `clinicaId` y `sedeId`; solo lee.
import type { Lote } from '../../../model/inventario/lote';
import type { ProductoDeAlerta } from '../../../model/inventario/alerta';
import type { ProductoConLotes } from './existencias.repository.port';

export interface LoteConProducto {
  lote: Lote;
  producto: ProductoDeAlerta;
}

export interface ProductoCandidatoStockBajo extends ProductoConLotes {
  proveedorPreferidoId?: string | null;
}

export interface AlertasRepositoryPort {
  /**
   * Productos activos cuyo mínimo positivo supera la existencia disponible en la sede al día `hoy`
   * (`AAAA-MM-DD`). Incluye sus lotes con saldo para que el dominio recalcule la alerta.
   */
  candidatosStockBajo(
    clinicaId: string,
    sedeId: string,
    hoy: string,
  ): Promise<ProductoCandidatoStockBajo[]>;

  /**
   * Lotes de la sede con saldo negativo, o con saldo positivo y fecha de vencimiento hasta
   * `vencenHasta` (`AAAA-MM-DD`, incluida; los ya vencidos entran). Sin el lote técnico en esta
   * segunda rama (no tiene fecha).
   */
  lotesConAlerta(
    clinicaId: string,
    sedeId: string,
    vencenHasta: string,
  ): Promise<LoteConProducto[]>;
}

export const ALERTAS_REPOSITORY_PORT = Symbol('ALERTAS_REPOSITORY_PORT');
