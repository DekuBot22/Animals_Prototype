// Feature M0-001
import type { SesionNavegador } from '../../../model/identidad/sesion-navegador';
import type { ContextoTransaccion } from '../transaccion.port';

export interface SesionSsoRepositoryPort {
  crear(sesion: SesionNavegador, tx?: ContextoTransaccion): Promise<void>;
  /** Busca por el id de la cookie (el id es el secreto; la clínica sale de la fila). */
  buscarPorId(id: string): Promise<SesionNavegador | null>;
  /** Revoca la sesión si es del usuario y de la clínica indicados; devuelve si revocó alguna. */
  revocar(id: string, usuarioId: string, clinicaId: string | null, ahora: Date): Promise<boolean>;
}

export const SESION_SSO_REPOSITORY_PORT = Symbol('SESION_SSO_REPOSITORY_PORT');
