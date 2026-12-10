// Feature BASE
// Sesión del usuario: el token que M0 entrega al canjear el código (POST /auth/token) y los datos
// de GET /auth/yo.
// Se guarda en sessionStorage (se cierra con la pestaña). NUNCA se guarda la contraseña.

import type { DatosUsuario, RespuestaToken } from '../api/plataforma';
import { ZONA_POR_DEFECTO } from '../lib/fechas';
import { guardarSedeActiva } from './sedeActiva';

export interface Sesion {
  token: string;
  // Milisegundos desde 1970; después de esto el backend responde 401 NO_AUTENTICADO.
  expiraEn: number;
  usuarioId: string;
  nombre: string;
  email: string;
  // Nulo para el superadministrador (no pertenece a ninguna clínica).
  clinicaId: string | null;
  roles: string[];
  sedes: string[];
  zonaHoraria: string;
  debeCambiarContrasena: boolean;
}

const CLAVE = 'vet.m2.sesion';

export function leerClaims(token: string): Record<string, unknown> {
  const carga = token.split('.')[1];
  if (!carga) return {};
  try {
    const base64 = carga.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      Array.from(atob(base64), (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
    );
    const analizado: unknown = JSON.parse(json);
    return typeof analizado === 'object' && analizado !== null
      ? (analizado as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

// `expiraEn` de la respuesta: segundos de vigencia, instante en milisegundos o fecha ISO.
function instanteDeExpiracion(token: string, expiraEn: number | string, ahora: number): number {
  const claims = leerClaims(token);
  if (typeof claims.exp === 'number') return claims.exp * 1000;
  if (typeof expiraEn === 'number') return expiraEn > 1e11 ? expiraEn : ahora + expiraEn * 1000;
  const fecha = Date.parse(expiraEn);
  return Number.isNaN(fecha) ? ahora + 60 * 60 * 1000 : fecha;
}

export function sesionDesdeToken(
  respuesta: RespuestaToken,
  yo?: DatosUsuario,
  ahora = Date.now(),
): Sesion {
  const { usuario, tokenAcceso } = respuesta;
  const claims = leerClaims(tokenAcceso);
  return {
    token: tokenAcceso,
    expiraEn: instanteDeExpiracion(tokenAcceso, respuesta.expiraEn, ahora),
    usuarioId: yo?.usuarioId ?? usuario.usuarioId,
    nombre: yo?.nombre ?? usuario.nombre,
    email: yo?.email ?? '',
    clinicaId: yo?.clinicaId ?? usuario.clinicaId ?? null,
    roles: yo?.roles ?? usuario.roles ?? [],
    sedes: yo?.sedes ?? usuario.sedes ?? [],
    zonaHoraria:
      yo?.zonaHoraria ??
      (typeof claims.zonaHoraria === 'string' ? claims.zonaHoraria : ZONA_POR_DEFECTO),
    debeCambiarContrasena: yo?.debeCambiarContrasena ?? usuario.debeCambiarContrasena ?? false,
  };
}

export function estaVencida(sesion: Sesion, ahora = Date.now()): boolean {
  return ahora >= sesion.expiraEn;
}

export function cargarSesion(): Sesion | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE);
    if (!crudo) return null;
    const sesion = JSON.parse(crudo) as Sesion;
    return sesion.token && !estaVencida(sesion) ? sesion : null;
  } catch {
    return null;
  }
}

export function guardarSesion(sesion: Sesion | null): void {
  try {
    if (sesion) sessionStorage.setItem(CLAVE, JSON.stringify(sesion));
    else {
      sessionStorage.removeItem(CLAVE);
      // La sede activa es de la sesión: al cerrarla no queda para el siguiente usuario.
      guardarSedeActiva(null);
    }
  } catch {
    // Sin almacenamiento (modo privado estricto): la sesión vive solo en memoria.
  }
}
