// Feature M2-001
import type { CitaEnAgenda } from '../../../model/horarios/cita-en-agenda';

export const CITAS_EN_RANGO_PORT = Symbol('CITAS_EN_RANGO_PORT');

export interface CitasEnRangoPort {
  /** Citas del veterinario en la clínica que se cruzan con el rango semiabierto. M2-005 aporta la consulta real. */
  listar(consulta: {
    clinicaId: string;
    veterinarioId: string;
    desde: Date;
    hasta?: Date;
  }): Promise<CitaEnAgenda[]>;
}
