// Feature M1-014
// Acceso a datos de las adendas. Todo filtra por `clinicaId`. FR-003: solo crea y lee; no hay
// operaciones para cambiar ni borrar una adenda. La hora (`creadaEn`) la pone la base de datos al crear
// (FR-002) y vuelve en la adenda devuelta.
import type { Adenda, NuevaAdenda } from '../../../model/clinica/adenda';

export interface AdendaRepositoryPort {
  crear(nueva: NuevaAdenda): Promise<Adenda>;

  /** Las adendas de esas atenciones, de la más antigua a la más reciente (y por `id` si empatan). */
  listarPorAtenciones(clinicaId: string, atencionIds: readonly string[]): Promise<Adenda[]>;
}

export const ADENDA_REPOSITORY_PORT = Symbol('ADENDA_REPOSITORY_PORT');
