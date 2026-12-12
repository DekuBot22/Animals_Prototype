// Feature M2-007
// Feature M2-008
import { DatosInvalidosError } from '../../errors/error-dominio';

export const MOTIVOS_CANCELACION_MANUAL = ['SOLICITUD_TUTOR', 'DECISION_CLINICA', 'OTRO'] as const;
export const MAX_OBSERVACION_CITA = 500;
export type MotivoManual = (typeof MOTIVOS_CANCELACION_MANUAL)[number];
export type MotivoCancelacion = MotivoManual | 'MASCOTA_INACTIVADA';
export type TipoCambioCita = 'REPROGRAMACION' | 'CANCELACION' | 'INASISTENCIA';

export interface RegistroCambioCita {
  clinicaId: string;
  citaId: string;
  registradoPor: string | null;
  registradoPorNombre: string | null;
  registradoEn: Date;
}

export type CambioCita = RegistroCambioCita & DatosCambioCita;

export type DatosCambioCita = {
  observacion: string | null;
} & (
  | {
      tipo: 'REPROGRAMACION';
      inicioAnterior: Date;
      inicioNuevo: Date;
      veterinarioAnteriorId: string;
      veterinarioNuevoId: string;
      motivo: null;
    }
  | {
      tipo: 'CANCELACION';
      inicioAnterior: null;
      inicioNuevo: null;
      veterinarioAnteriorId: null;
      veterinarioNuevoId: null;
      motivo: MotivoCancelacion;
    }
  | {
      tipo: 'INASISTENCIA';
      inicioAnterior: Date;
      inicioNuevo: null;
      veterinarioAnteriorId: string | null;
      veterinarioNuevoId: null;
      motivo: null;
    }
);

export function cancelacionManual(
  motivo: string,
  observacion?: string,
): { motivo: MotivoManual; observacion: string | null } {
  if (!esMotivoManual(motivo)) {
    throw new DatosInvalidosError([
      { campo: 'motivo', problema: 'Seleccione un motivo de cancelación válido.' },
    ]);
  }
  const nota = observacion?.trim() || null;
  if (motivo === 'OTRO' && !nota) {
    throw new DatosInvalidosError([
      { campo: 'observacion', problema: 'Escriba una observación para el motivo Otro.' },
    ]);
  }
  return { motivo, observacion: nota };
}

function esMotivoManual(motivo: string): motivo is MotivoManual {
  return (MOTIVOS_CANCELACION_MANUAL as readonly string[]).includes(motivo);
}
