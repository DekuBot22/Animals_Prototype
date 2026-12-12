// Feature M2-010
import type { ContextoTransaccion } from '../../out/transaccion.port';

export const MARCAR_CITA_COMO_ATENDIDA = Symbol('MARCAR_CITA_COMO_ATENDIDA');

export interface DatosAtencionFinalizada {
  citaId?: string | null;
  atencionId: string;
  finalizadaEn: Date;
  veterinarioUsuarioId: string;
}

export interface MarcarCitaComoAtendidaUseCase {
  marcar(clinicaId: string, datos: DatosAtencionFinalizada, tx: ContextoTransaccion): Promise<void>;
}
