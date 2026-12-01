// Feature M1-005
// Puerto de entrada de «Registrar fallecimiento»: lo que el controller puede pedirle al caso de
// uso. La clínica y el responsable salen del actor (token), nunca de la ruta ni del cuerpo.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface RegistrarFallecimientoComando {
  /** `YYYY-MM-DD`; llega sin validar. */
  fecha: unknown;
  causa?: unknown;
  /** Versión de la mascota que el cliente leyó. */
  version: number;
}

export interface FallecimientoRegistrado {
  mascotaId: string;
  estado: 'FALLECIDA';
  version: number;
}

export interface RegistrarFallecimientoUseCase {
  registrarFallecimiento(
    actor: UsuarioAutenticado,
    mascotaId: string,
    comando: RegistrarFallecimientoComando,
  ): Promise<FallecimientoRegistrado>;
}

export const REGISTRAR_FALLECIMIENTO_USE_CASE = Symbol('REGISTRAR_FALLECIMIENTO_USE_CASE');
