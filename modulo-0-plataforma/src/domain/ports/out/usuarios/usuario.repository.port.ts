// Feature M0-004
// Feature M0-005
// Acceso a datos de los usuarios de una clínica. Todo se filtra por `clinicaId`: un usuario de otra
// clínica no existe para quien pregunta (NFR-001). Nunca devuelve el hash de la contraseña.
import type { Usuario } from '../../../model/usuarios/usuario';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export interface UsuarioLeido {
  usuario: Usuario;
  creadoEn: Date;
  actualizadoEn: Date;
}

export interface FiltroUsuariosLeidos {
  /** Texto en el nombre o el correo, sin distinguir mayúsculas. */
  q?: string;
  rol?: string;
  activo?: boolean;
}

/** S-M0-01 (M0-005): `rol` obligatorio; `sedeId` y `activo` acotan. */
export interface FiltroUsuariosPorRol {
  rol: string;
  sedeId?: string;
  activo: boolean;
}

export interface UsuarioRepositoryPort {
  listar(
    clinicaId: string,
    filtro: FiltroUsuariosLeidos,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<UsuarioLeido>>;

  /**
   * M0-005: todos los usuarios de la clínica con el rol (y la sede, si se indica) y el estado
   * pedidos, por nombre, sin paginar: es la lista completa que consumen los demás módulos.
   */
  listarPorRol(clinicaId: string, filtro: FiltroUsuariosPorRol): Promise<UsuarioLeido[]>;

  buscar(
    clinicaId: string,
    usuarioId: string,
    tx?: ContextoTransaccion,
  ): Promise<UsuarioLeido | null>;

  /**
   * Guarda el usuario nuevo con sus sedes y el hash de su contraseña temporal (debe cambiarla al
   * entrar); autor en `creado_por` y `actualizado_por` (FR-007). Si la base rechaza un correo
   * repetido (carrera entre dos altas), lanza `EMAIL_DUPLICADO`.
   */
  crear(
    usuario: Usuario,
    contrasenaHash: string,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<void>;

  /**
   * Guarda nombre, roles, tarjeta y sedes si la versión en la base sigue siendo la de `usuario`; la
   * sube en uno y deja autor y hora de la base (FR-007). `false` = otra persona lo modificó antes.
   */
  guardarDatos(usuario: Usuario, actorId: string, tx: ContextoTransaccion): Promise<boolean>;

  /** Igual que `guardarDatos`, para el estado activo/inactivo. */
  guardarEstado(usuario: Usuario, actorId: string, tx: ContextoTransaccion): Promise<boolean>;

  /**
   * FR-006: reemplaza el hash, obliga a cambiar la contraseña al entrar y limpia el bloqueo por
   * intentos fallidos; sube la versión y deja autor y hora de la base. `false` si el usuario no
   * existe en la clínica.
   */
  restablecerContrasena(
    clinicaId: string,
    usuarioId: string,
    contrasenaHash: string,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;

  /** FR-004: administradores ACTIVOS de la clínica sin contar a `exceptoUsuarioId`. */
  contarAdministradoresActivos(
    clinicaId: string,
    exceptoUsuarioId: string | null,
    tx: ContextoTransaccion,
  ): Promise<number>;
}

export const USUARIO_REPOSITORY_PORT = Symbol('USUARIO_REPOSITORY_PORT');
