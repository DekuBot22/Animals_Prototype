// Feature M1-009
// Feature M1-010
// Acceso a datos de las atenciones. Todo se filtra por `clinicaId`: una atención de otra clínica no
// existe para quien pregunta. Una atención FINALIZADA no se escribe ni se borra (BR-001): `guardar` y
// `eliminarBorrador` solo actúan sobre un BORRADOR.
import type { Atencion } from '../../../model/clinica/atencion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface AtencionRepositoryPort {
  buscar(clinicaId: string, atencionId: string, tx?: ContextoTransaccion): Promise<Atencion | null>;

  /** La atención de una cita (una cita solo tiene una), si existe. */
  buscarPorCita(
    clinicaId: string,
    citaId: string,
    tx?: ContextoTransaccion,
  ): Promise<Atencion | null>;

  /** Los borradores del veterinario, del más reciente al más antiguo. */
  listarBorradoresDe(
    clinicaId: string,
    veterinarioId: string,
    tx?: ContextoTransaccion,
  ): Promise<Atencion[]>;

  /** Una cita repetida (también en una carrera, por el índice único parcial) lanza `CITA_YA_TIENE_ATENCION`. */
  crear(atencion: Atencion, creadoPor: string, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Guarda el contenido y el estado si la versión en la base sigue siendo la de `atencion` y la
   * atención sigue en BORRADOR, y sube la versión en uno. `false` = otra persona la modificó o ya
   * está finalizada.
   */
  guardar(atencion: Atencion, actualizadoPor: string, tx?: ContextoTransaccion): Promise<boolean>;

  /**
   * M1-010: toma el bloqueo de la fila de un BORRADOR dentro de la transacción (sin cambiar su
   * versión ni su contenido) para que agregar o quitar una línea y finalizar no se crucen: quien
   * llega segundo espera y vuelve a leer. `false` = no existe o ya no es un borrador.
   */
  bloquearBorrador(
    clinicaId: string,
    atencionId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;

  /** Borra un BORRADOR con sus líneas. `false` = no existe o ya no es un borrador. */
  eliminarBorrador(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;
}

export const ATENCION_REPOSITORY_PORT = Symbol('ATENCION_REPOSITORY_PORT');
