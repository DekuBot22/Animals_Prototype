// Feature M1-004
// Acceso a datos de las mascotas. Todo se filtra por `clinicaId`: una mascota de otra clínica no
// existe para quien pregunta. Nada se borra: no hay operación de borrado (el número de historia
// nunca se reutiliza).
import type { Mascota } from '../../../model/registro/mascota';
import type { ContextoTransaccion } from '../transaccion.port';

export interface MascotaRepositoryPort {
  buscar(clinicaId: string, mascotaId: string, tx?: ContextoTransaccion): Promise<Mascota | null>;

  /** Todas las mascotas del tutor (activas y fallecidas), por nombre y número de historia. */
  listarPorTutor(clinicaId: string, tutorId: string, tx?: ContextoTransaccion): Promise<Mascota[]>;

  /**
   * Cuántas mascotas `ACTIVA` tiene cada tutor de la lista (los que no tienen ninguna van con 0).
   * Es el `mascotasActivas` de la búsqueda de tutores (M1-003).
   */
  contarActivasPorTutor(
    clinicaId: string,
    tutorIds: string[],
    tx?: ContextoTransaccion,
  ): Promise<Map<string, number>>;

  /** Un microchip repetido en la clínica (también en una carrera) lanza `MICROCHIP_DUPLICADO`. */
  crear(mascota: Mascota, creadoPor: string, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Guarda datos, alertas, tutor y auditoría si la versión en la base sigue siendo la de `mascota`,
   * y la sube en uno. `false` = otra persona la modificó antes. Un microchip que ya es de otra
   * mascota lanza `MICROCHIP_DUPLICADO`.
   */
  guardar(mascota: Mascota, actualizadoPor: string, tx?: ContextoTransaccion): Promise<boolean>;
}

export const MASCOTA_REPOSITORY_PORT = Symbol('MASCOTA_REPOSITORY_PORT');
