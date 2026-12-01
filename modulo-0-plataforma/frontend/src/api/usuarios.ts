// Feature M0-004
import { peticion } from './http';
import type { Pagina } from './clinicas';

export interface UsuarioClinica {
  usuarioId: string;
  nombre: string;
  email: string;
  roles: string[];
  sedes: string[];
  tarjetaProfesional: string | null;
  activo: boolean;
  version: number;
  /** ISO 8601 con el offset de la zona horaria de la clínica (FR-007). */
  actualizadoEn?: string;
}

export interface FiltroUsuarios {
  q?: string;
  rol?: string;
  activo?: string;
  pagina: number;
  tamanoPagina: number;
}

export interface CuerpoUsuario {
  nombre: string;
  roles: string[];
  sedes: string[];
  tarjetaProfesional?: string;
}

export const listarUsuarios = (f: FiltroUsuarios) =>
  peticion<Pagina<UsuarioClinica>>('/admin/usuarios', { consulta: { ...f } });

export const crearUsuario = (datos: CuerpoUsuario & { email: string }) =>
  peticion<{ usuarioId: string; contrasenaTemporal: string }>('/admin/usuarios', {
    method: 'POST',
    body: datos,
  });

export const editarUsuario = (id: string, datos: CuerpoUsuario & { version: number }) =>
  peticion<unknown>(`/admin/usuarios/${id}`, { method: 'PUT', body: datos });

export const cambiarEstadoUsuario = (id: string, datos: { activo: boolean; version: number }) =>
  peticion<unknown>(`/admin/usuarios/${id}/estado`, { method: 'PATCH', body: datos });

export const restablecerContrasena = (id: string) =>
  peticion<{ contrasenaTemporal: string }>(`/admin/usuarios/${id}/restablecer-contrasena`, {
    method: 'POST',
  });
