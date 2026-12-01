// Feature M1-001
// Acceso a datos de las especies. Todo se filtra por `clinicaId`: una especie de otra clínica no
// existe para quien pregunta. Nada se borra (BR-002).
import type { Especie } from '../../../model/catalogos/especie';
import type { ContextoTransaccion } from '../transaccion.port';

export interface EspecieRepositoryPort {
  /** Todas las de la clínica, activas e inactivas, por nombre. */
  listar(clinicaId: string, tx?: ContextoTransaccion): Promise<Especie[]>;

  buscar(clinicaId: string, especieId: string, tx?: ContextoTransaccion): Promise<Especie | null>;

  /** Un código repetido en la clínica (también en una carrera entre dos altas) lanza `ESPECIE_DUPLICADA`. */
  crear(especie: Especie, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Guarda nombre y estado si la versión en la base sigue siendo la de `especie`, y la sube en uno.
   * `false` = otra persona la modificó antes.
   */
  guardar(especie: Especie, tx?: ContextoTransaccion): Promise<boolean>;

  /**
   * FR-001: inserta las que falten por `(clinicaId, codigo)` y no toca las que ya existen
   * (`INSERT … ON CONFLICT DO NOTHING`): idempotente y seguro entre instancias.
   */
  sembrar(especies: Especie[], tx?: ContextoTransaccion): Promise<void>;
}

export const ESPECIE_REPOSITORY_PORT = Symbol('ESPECIE_REPOSITORY_PORT');
