// Feature M4-001
// Acceso a datos de los proveedores. Todo se filtra por `clinicaId`: un proveedor de otra clínica
// no existe para quien pregunta. Nada se borra: no hay operación de borrado (se inactiva).
import type { Proveedor } from '../../../model/catalogo/proveedor';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface FiltroDeProveedores {
  /** Texto en la razón social, el contacto o el NIT (sin distinguir mayúsculas). */
  q?: string;
  /** Sin valor = activos e inactivos. */
  activo?: boolean;
}

export interface ProveedorRepositoryPort {
  /** Orden: razón social, id. */
  listar(
    clinicaId: string,
    filtro: FiltroDeProveedores,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<Proveedor>>;

  buscar(
    clinicaId: string,
    proveedorId: string,
    tx?: ContextoTransaccion,
  ): Promise<Proveedor | null>;

  /** Un NIT repetido en la clínica (también en una carrera) lanza `PROVEEDOR_DUPLICADO`. */
  crear(proveedor: Proveedor, creadoPor: string, tx?: ContextoTransaccion): Promise<void>;

  /**
   * Guarda los datos y la auditoría si la versión en la base sigue siendo la de `proveedor`, y
   * sube la versión en uno. `false` = otra persona lo modificó antes. Un NIT que ya es de otro
   * proveedor lanza `PROVEEDOR_DUPLICADO`.
   */
  guardar(proveedor: Proveedor, actualizadoPor: string, tx?: ContextoTransaccion): Promise<boolean>;
}

export const PROVEEDOR_REPOSITORY_PORT = Symbol('PROVEEDOR_REPOSITORY_PORT');
