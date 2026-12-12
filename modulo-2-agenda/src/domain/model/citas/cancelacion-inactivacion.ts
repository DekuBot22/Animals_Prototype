// Feature M2-011
import type { CambioCita } from './cambio-cita';

export const ESTADOS_CITA_CANCELABLE_POR_INACTIVACION = ['PROGRAMADA', 'EN_SALA'] as const;
export const MOTIVO_CANCELACION_POR_INACTIVACION = 'MASCOTA_INACTIVADA';

export interface IdentidadMascota {
  clinicaId: string;
  mascotaId: string;
}

export interface CancelacionInactivacion extends IdentidadMascota {
  motivo: 'FALLECIMIENTO';
  fecha: string;
  registradaEn: Date;
  eventoId: string;
}

export function registrarCancelacionPorInactivacion(
  clinicaId: string,
  citaId: string,
  ahora: Date,
): CambioCita {
  return {
    clinicaId,
    citaId,
    tipo: 'CANCELACION',
    motivo: MOTIVO_CANCELACION_POR_INACTIVACION,
    observacion: null,
    registradoPor: null,
    registradoPorNombre: null,
    registradoEn: ahora,
    inicioAnterior: null,
    inicioNuevo: null,
    veterinarioAnteriorId: null,
    veterinarioNuevoId: null,
  };
}
