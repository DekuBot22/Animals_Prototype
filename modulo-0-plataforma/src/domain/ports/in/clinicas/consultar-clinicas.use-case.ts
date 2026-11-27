// Feature M0-002
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';

export interface ConsultaClinicas extends Partial<ParametrosPaginacion> {
  q?: string;
  estado?: string;
}

export interface ResumenClinicaVista {
  clinicaId: string;
  nombreComercial: string;
  nit: string;
  plan: string;
  estado: string;
  sedes: number;
  usuariosActivos: number;
}

export interface ClinicaVista extends ResumenClinicaVista {
  razonSocial: string;
  zonaHoraria: string;
  motivoSuspension: string | null;
  version: number;
  /** ISO 8601 con el offset de la zona horaria de la clínica. */
  creadoEn: string;
  actualizadoEn: string;
}

export interface ConsultarClinicasUseCase {
  listar(consulta: ConsultaClinicas): Promise<Pagina<ResumenClinicaVista>>;
  detalle(clinicaId: string): Promise<ClinicaVista>;
}

export const CONSULTAR_CLINICAS_USE_CASE = Symbol('CONSULTAR_CLINICAS_USE_CASE');
