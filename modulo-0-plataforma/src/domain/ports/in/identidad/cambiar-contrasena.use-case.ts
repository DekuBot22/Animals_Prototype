// Feature M0-001
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface CambiarContrasenaComando {
  contrasenaActual: string;
  contrasenaNueva: string;
}

export interface CambiarContrasenaUseCase {
  ejecutar(actor: UsuarioAutenticado, comando: CambiarContrasenaComando): Promise<void>;
}

export const CAMBIAR_CONTRASENA_USE_CASE = Symbol('CAMBIAR_CONTRASENA_USE_CASE');
