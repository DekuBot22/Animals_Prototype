// Feature M4-003
// Acceso a datos de las entradas de mercancía. Todo se filtra por `clinicaId`. No hay operación de
// cambio ni de borrado: una entrada no se edita.
import type { EntradaMercancia } from '../../../model/inventario/entrada-mercancia';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface FiltroDeEntradas {
  /** Instante desde el cual se recibió (incluido). */
  desde?: Date;
  /** Instante hasta el cual se recibió (excluido). */
  hasta?: Date;
  proveedorId?: string;
}

export interface EntradaMercanciaRepositoryPort {
  crear(entrada: EntradaMercancia, tx?: ContextoTransaccion): Promise<void>;

  /** De una sede; orden: `recibidaEn` descendente, id descendente. */
  listar(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeEntradas,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<EntradaMercancia>>;

  buscar(
    clinicaId: string,
    entradaId: string,
    tx?: ContextoTransaccion,
  ): Promise<EntradaMercancia | null>;
}

export const ENTRADA_MERCANCIA_REPOSITORY_PORT = Symbol('ENTRADA_MERCANCIA_REPOSITORY_PORT');
