// Feature M0-001
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface CerrarSesionUseCase {
  /** Revoca la sesión de navegador del usuario; las sesiones ya entregadas a las apps vencen solas. */
  ejecutar(actor: UsuarioAutenticado, sesionNavegadorId?: string): Promise<void>;
}

export const CERRAR_SESION_USE_CASE = Symbol('CERRAR_SESION_USE_CASE');
