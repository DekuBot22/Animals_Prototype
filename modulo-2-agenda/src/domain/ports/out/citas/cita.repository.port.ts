// Feature M2-005
// Feature M2-007
// Feature M2-006
import type {
  CitaAgendaGuardada,
  DetalleCitaGuardada,
  EstadoAgenda,
} from '../../../model/citas/agenda';
import type { Cita } from '../../../model/citas/cita';
import type { Rango } from '../../../model/horarios/bloqueo';
import type { CitaEnAgenda } from '../../../model/horarios/cita-en-agenda';
import type { ContextoTransaccion } from '../transaccion.port';

export const CITA_REPOSITORY = Symbol('CITA_REPOSITORY');

export interface CitaVeterinario extends CitaEnAgenda {
  veterinarioId: string;
}

export interface FiltrosAgenda {
  veterinarioId?: string;
  estado?: EstadoAgenda;
}

export interface CitaRepositoryPort {
  listarAgenda(
    clinicaId: string,
    sedeId: string,
    rango: Rango,
    filtros: FiltrosAgenda,
  ): Promise<CitaAgendaGuardada[]>;
  obtenerDetalleAgenda(
    clinicaId: string,
    citaId: string,
    tx?: ContextoTransaccion,
  ): Promise<DetalleCitaGuardada | null>;
  listarProgramadas(
    clinicaId: string,
    veterinarios: readonly string[],
    rango: Rango,
    tx?: ContextoTransaccion,
  ): Promise<CitaVeterinario[]>;
  insertar(cita: Cita, tx: ContextoTransaccion): Promise<string>;
}
