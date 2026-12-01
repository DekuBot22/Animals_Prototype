// Feature M1-002
// Acceso a datos del historial de precios: solo se agrega y se lee (NFR-001), nunca se edita ni se
// borra. Todo se filtra por `clinicaId`.
import type { HistorialPrecio } from '../../../model/catalogos/historial-precio';
import type { ContextoTransaccion } from '../transaccion.port';

export interface ServicioPrecioHistorialRepositoryPort {
  /** `cambiadoEn` lo pone la base (`now()`). Va en la misma transacción que el cambio de precio. */
  agregar(entrada: HistorialPrecio, tx?: ContextoTransaccion): Promise<void>;

  /** Del más reciente al más antiguo. */
  listar(
    clinicaId: string,
    servicioId: string,
    tx?: ContextoTransaccion,
  ): Promise<HistorialPrecio[]>;
}

export const SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT = Symbol(
  'SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT',
);
