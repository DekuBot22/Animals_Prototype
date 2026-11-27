// Feature M0-001
import type { DatosUsuarioActual } from '../../../model/identidad/respuesta-sesion';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface ConsultarUsuarioActualUseCase {
  ejecutar(actor: UsuarioAutenticado): Promise<DatosUsuarioActual>;
}

export const CONSULTAR_USUARIO_ACTUAL_USE_CASE = Symbol('CONSULTAR_USUARIO_ACTUAL_USE_CASE');
