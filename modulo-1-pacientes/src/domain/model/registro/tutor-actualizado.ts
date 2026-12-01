// Feature M1-003
// Feature M1-004
// Datos del evento `TUTOR_ACTUALIZADO` (docs/contratos-integracion.md, sección del evento). El
// contrato manda sobre los campos. `motivo` = DATOS_DE_CONTACTO en M1-003; M1-004 lo publica con
// CAMBIO_DE_TUTOR y la mascota que ahora es del tutor: `mascotaId` solo viaja con CAMBIO_DE_TUTOR.
import { fechaConOffset } from '../shared/fechas';
import type { Tutor } from './tutor';

export const TIPO_EVENTO_TUTOR_ACTUALIZADO = 'TUTOR_ACTUALIZADO';

export interface TutorActualizadoDatos {
  motivo: 'DATOS_DE_CONTACTO' | 'CAMBIO_DE_TUTOR';
  mascotaId: string | null;
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: string;
    numeroDocumento: string;
    email: string | null;
    telefono: string | null;
    aceptaRecordatorios: boolean;
  };
  /** ISO 8601 con el offset de la zona de la clínica; M2 descarta un evento más viejo. */
  actualizadoEn: string;
}

/** `cambioDeTutor` (M1-004): la mascota que ahora es de este tutor; sin él, es un cambio de contacto. */
export function datosDeTutorActualizado(
  tutor: Tutor,
  actualizadoEn: Date,
  zonaHoraria: string,
  cambioDeTutor?: { mascotaId: string },
): TutorActualizadoDatos {
  return {
    motivo: cambioDeTutor ? 'CAMBIO_DE_TUTOR' : 'DATOS_DE_CONTACTO',
    mascotaId: cambioDeTutor ? cambioDeTutor.mascotaId : null,
    tutor: {
      tutorId: tutor.id,
      nombre: tutor.nombre,
      tipoDocumento: tutor.documento.tipo,
      numeroDocumento: tutor.documento.numero,
      email: tutor.email,
      telefono: tutor.telefono,
      aceptaRecordatorios: tutor.aceptaRecordatorios,
    },
    actualizadoEn: fechaConOffset(actualizadoEn, zonaHoraria),
  };
}
