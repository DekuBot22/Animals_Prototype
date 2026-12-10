// Feature M2-007
import type { proyectarDetalle } from '../../../model/citas/agenda';
import type { CambioCitaGuardado } from '../../out/citas/cita-cambio.repository.port';

export const REPROGRAMAR_O_CANCELAR_CITA = Symbol('REPROGRAMAR_O_CANCELAR_CITA');

export interface SolicitudCambioCita {
  version: number;
  observacion?: string;
}

export interface SolicitudReprogramacion extends SolicitudCambioCita {
  inicio: string;
  veterinarioId?: string;
}

export interface SolicitudCancelacion extends SolicitudCambioCita {
  motivo: string;
}

type CambioCitaRespuesta = Omit<
  CambioCitaGuardado,
  'inicioAnterior' | 'inicioNuevo' | 'registradoEn'
> & {
  inicioAnterior: string | null;
  inicioNuevo: string | null;
  registradoEn: string;
};

export interface ReprogramarOCancelarCitaUseCase {
  reprogramar(
    citaId: string,
    solicitud: SolicitudReprogramacion,
  ): Promise<ReturnType<typeof proyectarDetalle>>;
  cancelar(
    citaId: string,
    solicitud: SolicitudCancelacion,
  ): Promise<ReturnType<typeof proyectarDetalle>>;
  cambios(citaId: string): Promise<{ items: CambioCitaRespuesta[] }>;
}
