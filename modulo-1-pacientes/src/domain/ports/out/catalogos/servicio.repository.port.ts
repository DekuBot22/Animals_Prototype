// Feature M1-002
// Feature M1-007
// Acceso a datos de los servicios clínicos. Todo se filtra por `clinicaId`: un servicio de otra
// clínica no existe para quien pregunta. Nada se borra (BR-002): archivar es marcar `archivadoEn`.
import type { ServicioClinico } from '../../../model/catalogos/servicio-clinico';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface FiltroDeServicios {
  /** Texto que debe aparecer en el código o en el nombre, sin distinguir mayúsculas. */
  q?: string;
  categoria?: string;
  incluirArchivados: boolean;
}

/** Filtros del catálogo de consulta (M1-007): solo servicios activos. */
export interface FiltroDelCatalogo {
  q?: string;
  categoria?: string;
  agendable?: boolean;
}

export interface ServicioRepositoryPort {
  /** M1-007: todos los servicios activos (no archivados) de la clínica, por nombre, sin paginar. */
  listarActivos(
    clinicaId: string,
    filtro: FiltroDelCatalogo,
    tx?: ContextoTransaccion,
  ): Promise<ServicioClinico[]>;

  /** Por nombre. Sin `incluirArchivados` solo los no archivados. */
  listar(
    clinicaId: string,
    filtro: FiltroDeServicios,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<ServicioClinico>>;

  /** Un servicio de la clínica en cualquier estado (también archivado); solo para responder lo guardado. */
  buscar(
    clinicaId: string,
    servicioId: string,
    tx?: ContextoTransaccion,
  ): Promise<ServicioClinico | null>;

  /** Solo un servicio NO archivado de la clínica; si no existe o está archivado, `null`. */
  buscarNoArchivado(
    clinicaId: string,
    servicioId: string,
    tx?: ContextoTransaccion,
  ): Promise<ServicioClinico | null>;

  /**
   * Un código repetido entre los servicios no archivados de la clínica (también en una carrera
   * entre dos altas, por el índice único parcial) lanza `CODIGO_SERVICIO_DUPLICADO`.
   */
  crear(servicio: ServicioClinico, creadoPor: string, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Guarda los campos editables, el estado y la auditoría si la versión en la base sigue siendo la
   * de `servicio` y el servicio sigue sin archivar, y sube la versión en uno. `false` = otra
   * persona lo modificó (o lo archivó) antes.
   */
  guardar(
    servicio: ServicioClinico,
    actualizadoPor: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;
}

export const SERVICIO_REPOSITORY_PORT = Symbol('SERVICIO_REPOSITORY_PORT');
