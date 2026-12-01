// Feature M1-003
// Acceso a datos de los tutores. Todo se filtra por `clinicaId`: un tutor de otra clínica no existe
// para quien pregunta. Nada se borra: no hay operación de borrado.
import type { Tutor } from '../../../model/registro/tutor';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface TutorRepositoryPort {
  /**
   * Busca por nombre, apellido o documento. `q` ya viene recortada y con al menos 2 caracteres; la
   * comparación ignora tildes y mayúsculas. Orden: nombres, apellidos, id.
   */
  buscarPorTexto(
    clinicaId: string,
    q: string,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<Tutor>>;

  buscar(clinicaId: string, tutorId: string, tx?: ContextoTransaccion): Promise<Tutor | null>;

  /** Un documento repetido en la clínica (también en una carrera) lanza `DOCUMENTO_DUPLICADO`. */
  crear(tutor: Tutor, creadoPor: string, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Guarda los datos y la auditoría si la versión en la base sigue siendo la de `tutor`, y sube la
   * versión en uno. `false` = otra persona lo modificó antes. Un documento que ya es de otro tutor
   * lanza `DOCUMENTO_DUPLICADO`.
   */
  guardar(tutor: Tutor, actualizadoPor: string, tx?: ContextoTransaccion): Promise<boolean>;
}

export const TUTOR_REPOSITORY_PORT = Symbol('TUTOR_REPOSITORY_PORT');
