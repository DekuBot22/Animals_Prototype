// Feature M0-004
// Puerto de entrada: el administrador de la clínica gestiona los usuarios de SU clínica. La clínica
// sale siempre del token (NFR-001), nunca de la ruta ni del cuerpo. Ninguna vista lleva el hash de
// la contraseña (NFR-001 de la spec).
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface UsuarioVista {
  usuarioId: string;
  nombre: string;
  email: string;
  roles: string[];
  sedes: string[];
  tarjetaProfesional: string | null;
  activo: boolean;
  version: number;
  /** ISO 8601 con el offset de la zona horaria de la clínica. */
  actualizadoEn: string;
}

export interface FiltroUsuarios {
  /** Texto en el nombre o el correo. */
  q?: string;
  rol?: string;
  activo?: boolean;
}

export interface CrearUsuarioComando {
  nombre: string;
  email: string;
  roles: string[];
  sedes: string[];
  tarjetaProfesional?: string;
}

export interface EditarUsuarioComando {
  nombre: string;
  roles: string[];
  sedes: string[];
  tarjetaProfesional?: string;
  version: number;
}

export interface CambiarEstadoUsuarioComando {
  activo: boolean;
  version: number;
}

export interface UsuarioCreado {
  usuarioId: string;
  /** Se entrega una sola vez; en la base solo queda su hash. */
  contrasenaTemporal: string;
}

export interface GestionarUsuariosYRolesUseCase {
  listar(
    actor: UsuarioAutenticado,
    filtro: FiltroUsuarios,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<UsuarioVista>>;
  crear(actor: UsuarioAutenticado, comando: CrearUsuarioComando): Promise<UsuarioCreado>;
  editar(
    actor: UsuarioAutenticado,
    usuarioId: string,
    comando: EditarUsuarioComando,
  ): Promise<UsuarioVista>;
  cambiarEstado(
    actor: UsuarioAutenticado,
    usuarioId: string,
    comando: CambiarEstadoUsuarioComando,
  ): Promise<UsuarioVista>;
  restablecerContrasena(
    actor: UsuarioAutenticado,
    usuarioId: string,
  ): Promise<{ contrasenaTemporal: string }>;
}

export const GESTIONAR_USUARIOS_Y_ROLES_USE_CASE = Symbol('GESTIONAR_USUARIOS_Y_ROLES_USE_CASE');
