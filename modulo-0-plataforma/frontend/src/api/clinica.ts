// Feature M0-003
// Cliente de «Mi clínica y sedes»: GET/PUT /admin/clinica y GET/POST/PUT/PATCH /admin/sedes.
import { peticion } from './http';

// GET /admin/clinica: el contrato garantiza `version`; el resto son los campos editables.
export interface DatosEditablesClinica {
  nombreComercial: string;
  telefono?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  zonaHoraria: string;
  /** Solo lectura (lo cambia el superadministrador): sirve para mostrar el cupo de sedes. */
  plan?: string;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn?: string;
}

export interface Sede {
  sedeId: string;
  nombre: string;
  direccion?: string | null;
  ciudad?: string | null;
  telefono?: string | null;
  activa: boolean;
  version: number;
  actualizadoEn?: string;
}

export interface CuerpoSede {
  nombre: string;
  direccion?: string;
  ciudad?: string;
  telefono?: string;
}

export const obtenerClinica = () => peticion<DatosEditablesClinica>('/admin/clinica');

export const actualizarClinica = (
  datos: Omit<DatosEditablesClinica, 'telefono' | 'direccion' | 'ciudad'> & {
    telefono?: string;
    direccion?: string;
    ciudad?: string;
  },
) => peticion<unknown>('/admin/clinica', { method: 'PUT', body: datos });

export const listarSedes = () => peticion<{ items: Sede[] }>('/admin/sedes');

export const crearSede = (datos: CuerpoSede) =>
  peticion<Sede>('/admin/sedes', { method: 'POST', body: datos });

export const editarSede = (id: string, datos: CuerpoSede & { version: number }) =>
  peticion<unknown>(`/admin/sedes/${id}`, { method: 'PUT', body: datos });

export const cambiarEstadoSede = (id: string, datos: { activa: boolean; version: number }) =>
  peticion<unknown>(`/admin/sedes/${id}/estado`, { method: 'PATCH', body: datos });
