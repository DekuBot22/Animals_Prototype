// Feature M2-005
import type { Rango } from '../horarios/bloqueo';

export interface EspacioDisponible extends Rango {
  veterinarioId: string;
  veterinarioNombre: string;
}
