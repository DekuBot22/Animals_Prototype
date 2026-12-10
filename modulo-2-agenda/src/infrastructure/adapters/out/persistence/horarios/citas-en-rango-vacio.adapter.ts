// Feature M2-001
import type { CitasEnRangoPort } from '../../../../../domain/ports/out/horarios/citas-en-rango.port';
import type { CitaEnAgenda } from '../../../../../domain/model/horarios/cita-en-agenda';

export class CitasEnRangoVacio implements CitasEnRangoPort {
  // M2-005 aporta el adaptador de la tabla cita.
  async listar(): Promise<CitaEnAgenda[]> {
    return [];
  }
}
