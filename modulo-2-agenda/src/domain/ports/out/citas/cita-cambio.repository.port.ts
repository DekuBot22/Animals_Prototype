// Feature M2-007
// Feature M2-008
// Feature M2-009
// Feature M2-010
import type { EstadoAgenda } from '../../../model/citas/agenda';
import type {
  CambioCita,
  MotivoCancelacion,
  TipoCambioCita,
} from '../../../model/citas/cambio-cita';
import type { Rango } from '../../../model/horarios/bloqueo';
import type { ContextoTransaccion } from '../transaccion.port';

export const CITA_CAMBIO_REPOSITORY = Symbol('CITA_CAMBIO_REPOSITORY');

export interface CitaBloqueada {
  atencionId: string | null;
  mascotaId: string;
  atiendeVeterinarioId: string | null;
  sedeId: string;
  estado: EstadoAgenda;
  version: number;
  inicio: Date;
  veterinarioId: string | null;
  duracionMin: number | null;
  zonaHoraria: string;
}

export interface VeterinarioCambio {
  veterinarioId: string;
  nombre: string;
}

export interface CambioCitaGuardado {
  cambioId: string;
  tipo: TipoCambioCita;
  inicioAnterior: Date | null;
  inicioNuevo: Date | null;
  veterinarioAnterior: VeterinarioCambio | null;
  veterinarioNuevo: VeterinarioCambio | null;
  motivo: MotivoCancelacion | null;
  observacion: string | null;
  registradoPor: { usuarioId: string; nombre: string | null } | null;
  registradoEn: Date;
}

export type ActualizacionCita = (
  | (Rango & { estado: 'PROGRAMADA'; veterinario: VeterinarioCambio })
  | { estado: 'CANCELADA'; motivo: MotivoCancelacion }
  | { estado: 'EN_SALA'; desdeAtencion?: true }
  | { estado: 'EN_ATENCION'; atiende: VeterinarioCambio }
  | { estado: 'NO_ASISTIO' }
  | { estado: 'ATENDIDA'; atencionId: string; atendidaEn: Date }
) & { usuarioId: string; ahora: Date };

export interface CitaCambioRepositoryPort {
  bloquear(
    clinicaId: string,
    citaId: string,
    tx: ContextoTransaccion,
  ): Promise<CitaBloqueada | null>;
  actualizar(
    clinicaId: string,
    citaId: string,
    version: number,
    cambio: ActualizacionCita,
    tx: ContextoTransaccion,
  ): Promise<void>;
  registrar(cambio: CambioCita, tx: ContextoTransaccion): Promise<void>;
  listarCambios(clinicaId: string, citaId: string): Promise<CambioCitaGuardado[]>;
}
