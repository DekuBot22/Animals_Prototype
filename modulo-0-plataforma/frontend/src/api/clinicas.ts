// Feature M0-002
import { peticion } from './http';
import type { Plan } from '../lib/planes';

export type EstadoClinica = 'ACTIVA' | 'SUSPENDIDA';

export interface ResumenClinica {
  clinicaId: string;
  nombreComercial: string;
  nit: string;
  plan: Plan;
  estado: EstadoClinica;
  sedes: number;
  usuariosActivos: number;
}

export interface Pagina<T> {
  items: T[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

// GET /admin/clinicas/{id}: el contrato solo garantiza `version`; el resto de campos son los de la
// tabla `clinica` y se muestran solo si llegan.
export interface DetalleClinica extends Partial<ResumenClinica> {
  clinicaId: string;
  version: number;
  razonSocial?: string;
  zonaHoraria?: string;
  motivoSuspension?: string | null;
}

export interface RegistroClinica {
  razonSocial: string;
  nombreComercial: string;
  nit: string;
  zonaHoraria?: string;
  plan: Plan;
  primeraSede: { nombre: string; direccion?: string; ciudad?: string; telefono?: string };
  administrador: { nombre: string; email: string };
}

export interface ClinicaRegistrada {
  clinicaId: string;
  sedeId: string;
  administrador: { usuarioId: string; email: string; contrasenaTemporal: string };
}

export interface FiltroClinicas {
  q?: string;
  estado?: string;
  pagina: number;
  tamanoPagina: number;
}

export const listarClinicas = (f: FiltroClinicas) =>
  peticion<Pagina<ResumenClinica>>('/admin/clinicas', { consulta: { ...f } });

export const detalleClinica = (id: string) => peticion<DetalleClinica>(`/admin/clinicas/${id}`);

export const registrarClinica = (datos: RegistroClinica) =>
  peticion<ClinicaRegistrada>('/admin/clinicas', { method: 'POST', body: datos });

export const cambiarEstadoClinica = (
  id: string,
  datos: { estado: EstadoClinica; motivo?: string; version: number },
) => peticion<unknown>(`/admin/clinicas/${id}/estado`, { method: 'PATCH', body: datos });

export const cambiarPlanClinica = (id: string, datos: { plan: Plan; version: number }) =>
  peticion<unknown>(`/admin/clinicas/${id}/plan`, { method: 'PATCH', body: datos });
