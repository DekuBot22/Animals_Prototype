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

// GET /admin/clinicas/{id} (y la respuesta de los PATCH): el resumen más la ficha completa. Los
// campos se declaran opcionales para que la pantalla tolere respuestas parciales; `version` siempre llega.
// Las fechas llegan con el offset de la zona horaria de la clínica.
export interface DetalleClinica extends Partial<ResumenClinica> {
  clinicaId: string;
  version: number;
  razonSocial?: string;
  zonaHoraria?: string;
  motivoSuspension?: string | null;
  creadoEn?: string;
  actualizadoEn?: string;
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
