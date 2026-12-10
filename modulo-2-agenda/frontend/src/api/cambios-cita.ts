// Feature M2-007
import type { DetalleCita } from './agenda';
import type { VeterinarioCita } from './citas';
import { peticion } from './http';

export const MOTIVOS_MANUALES = {
  SOLICITUD_TUTOR: 'Solicitud del tutor',
  DECISION_CLINICA: 'Decisión de la clínica',
  OTRO: 'Otro',
};
export type MotivoManual = keyof typeof MOTIVOS_MANUALES;
export type MotivoCancelacion = MotivoManual | 'MASCOTA_INACTIVADA';

export interface CambioCita {
  cambioId: string;
  tipo: 'REPROGRAMACION' | 'CANCELACION' | 'INASISTENCIA';
  inicioAnterior: string | null;
  inicioNuevo: string | null;
  veterinarioAnterior: VeterinarioCita | null;
  veterinarioNuevo: VeterinarioCita | null;
  motivo: MotivoCancelacion | null;
  observacion: string | null;
  registradoPor: { usuarioId: string; nombre: string | null } | null;
  registradoEn: string;
}

function ruta(citaId: string, accion: string) {
  return '/api/citas/' + encodeURIComponent(citaId) + '/' + accion;
}

export function consultarCambios(citaId: string) {
  return peticion<{ items: CambioCita[] }>(ruta(citaId, 'cambios'));
}

export function reprogramarCita(
  citaId: string,
  body: { inicio: string; veterinarioId?: string; observacion?: string; version: number },
) {
  return peticion<DetalleCita>(ruta(citaId, 'reprogramar'), { method: 'PATCH', body });
}

export function cancelarCita(
  citaId: string,
  body: { motivo: MotivoManual; observacion?: string; version: number },
) {
  return peticion<DetalleCita>(ruta(citaId, 'cancelar'), { method: 'PATCH', body });
}
