// Feature M0-001
import type { RespuestaSesion } from '../../../model/identidad/respuesta-sesion';

export interface IniciarSesionComando {
  email: string;
  contrasena: string;
}

export interface ResultadoInicioSesion {
  respuesta: RespuestaSesion;
  /** Sesión de navegador creada: su id viaja en la cookie `vet_sso`. */
  sesionNavegador: { id: string; expiraEn: Date };
}

export interface IniciarSesionUseCase {
  ejecutar(comando: IniciarSesionComando): Promise<ResultadoInicioSesion>;
}

export const INICIAR_SESION_USE_CASE = Symbol('INICIAR_SESION_USE_CASE');
