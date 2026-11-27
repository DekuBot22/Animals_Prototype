// Feature M0-002
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { ClinicaVista } from './consultar-clinicas.use-case';

export interface CambiarEstadoComando {
  estado: string;
  motivo?: string;
  version: number;
}

export interface CambiarPlanComando {
  plan: string;
  version: number;
}

export interface GestionarSuscripcionUseCase {
  cambiarEstado(
    actor: UsuarioAutenticado,
    clinicaId: string,
    comando: CambiarEstadoComando,
  ): Promise<ClinicaVista>;
  cambiarPlan(
    actor: UsuarioAutenticado,
    clinicaId: string,
    comando: CambiarPlanComando,
  ): Promise<ClinicaVista>;
}

export const GESTIONAR_SUSCRIPCION_USE_CASE = Symbol('GESTIONAR_SUSCRIPCION_USE_CASE');
