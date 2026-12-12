// Feature M2-009
import type { CitaEnSalaGuardada } from '../../../model/citas/sala-espera';
import type { Rango } from '../../../model/horarios/bloqueo';

export const SALA_ESPERA_REPOSITORY = Symbol('SALA_ESPERA_REPOSITORY');

export interface SalaEsperaRepositoryPort {
  listar(clinicaId: string, sedeId: string, rango: Rango): Promise<CitaEnSalaGuardada[]>;
}
