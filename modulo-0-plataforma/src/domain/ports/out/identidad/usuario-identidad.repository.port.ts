// Feature M0-001
// Acceso a datos de `usuario` (con sus sedes y su clínica) para iniciar sesión y cambiar la contraseña.
import type { Usuario } from '../../../model/identidad/usuario';
import type { ContextoTransaccion } from '../transaccion.port';

export interface UsuarioIdentidadRepositoryPort {
  /**
   * Busca por correo ya normalizado y bloquea la fila hasta el fin de la transacción
   * (`SELECT … FOR UPDATE`): dos intentos simultáneos no se pisan el conteo de fallos.
   * Es la única búsqueda que no conoce la clínica: el correo es único en toda la plataforma.
   */
  bloquearPorEmail(email: string, tx: ContextoTransaccion): Promise<Usuario | null>;

  /** Busca por id dentro de la clínica indicada (`null` = `SUPERADMIN`). */
  buscarPorId(
    usuarioId: string,
    clinicaId: string | null,
    tx?: ContextoTransaccion,
  ): Promise<Usuario | null>;

  /** Guarda el conteo de intentos fallidos y el bloqueo. */
  guardarIntentos(usuario: Usuario, tx: ContextoTransaccion): Promise<void>;

  /** Guarda el hash nuevo y deja `debeCambiarContrasena = false`. */
  guardarContrasena(usuario: Usuario, tx: ContextoTransaccion): Promise<void>;
}

export const USUARIO_IDENTIDAD_REPOSITORY_PORT = Symbol('USUARIO_IDENTIDAD_REPOSITORY_PORT');
