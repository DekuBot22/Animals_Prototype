// Feature M0-001
export interface AutorizarAppComando {
  volverA: string;
  /** Id de la sesión de navegador (cookie `vet_sso`), si llegó. */
  sesionNavegadorId?: string;
}

export type ResultadoAutorizacion =
  /** Hay sesión de navegador vigente: se devuelve al usuario a esta URL con el código. */
  | { tipo: 'CODIGO'; url: string }
  /** No hay sesión: el usuario debe iniciar sesión en M0 y volver. */
  | { tipo: 'LOGIN' };

export interface AutorizarAppUseCase {
  ejecutar(comando: AutorizarAppComando): Promise<ResultadoAutorizacion>;
}

export const AUTORIZAR_APP_USE_CASE = Symbol('AUTORIZAR_APP_USE_CASE');
