// Feature M1-001
// Cliente de «Especies y vacunas»: especies, razas y esquemas de vacunación del backend de M1.
import { peticion } from './http';

export interface RazaApi {
  razaId: string;
  nombre: string;
  activa: boolean;
  version: number;
}

export interface EspecieApi {
  especieId: string;
  codigo: string;
  nombre: string;
  activa: boolean;
  version: number;
  razas: RazaApi[];
}

export interface DosisApi {
  dosisCodigo: string;
  nombre: string;
  orden: number;
  edadMinimaSemanas: number;
  /** Nulo = última dosis del esquema (no genera próxima dosis). */
  intervaloDias: number | null;
  activa: boolean;
}

export interface EsquemaApi {
  especieId: string;
  /** Nulo mientras la especie no tiene esquema guardado (versión 0 y sin dosis). */
  nombre: string | null;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica; nulo si no hay esquema guardado. */
  actualizadoEn: string | null;
  dosis: DosisApi[];
}

export interface CuerpoDosis {
  dosisCodigo: string;
  nombre: string;
  orden: number;
  edadMinimaSemanas: number;
  intervaloDias?: number;
}

export interface CuerpoEsquema {
  nombre: string;
  dosis: CuerpoDosis[];
  /** Obligatoria si el esquema ya existe. */
  version?: number;
}

// El administrador ve también lo inactivo (GET /api/especies con `incluirInactivas`).
export const listarEspecies = () =>
  peticion<{ items: EspecieApi[] }>('/api/especies', { consulta: { incluirInactivas: true } });

export const crearEspecie = (datos: { codigo: string; nombre: string }) =>
  peticion<EspecieApi>('/admin/especies', { method: 'POST', body: datos });

export const actualizarEspecie = (
  especieId: string,
  datos: { nombre: string; activa: boolean; version: number },
) => peticion<EspecieApi>(`/admin/especies/${especieId}`, { method: 'PUT', body: datos });

export const crearRaza = (especieId: string, datos: { nombre: string }) =>
  peticion<RazaApi>(`/admin/especies/${especieId}/razas`, { method: 'POST', body: datos });

export const actualizarRaza = (
  razaId: string,
  datos: { nombre: string; activa: boolean; version: number },
) => peticion<RazaApi>(`/admin/razas/${razaId}`, { method: 'PUT', body: datos });

export const obtenerEsquema = (especieId: string) =>
  peticion<EsquemaApi>(`/api/esquemas-vacunacion/${especieId}`);

export const guardarEsquema = (especieId: string, datos: CuerpoEsquema) =>
  peticion<EsquemaApi>(`/admin/esquemas-vacunacion/${especieId}`, { method: 'PUT', body: datos });
