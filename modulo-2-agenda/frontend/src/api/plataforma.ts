// Feature BASE
// Lo que M2 pide a M0 (backend de la plataforma, `VITE_PLATAFORMA_URL`): el canje del código del
// inicio de sesión único (POST /auth/token), los datos y el cierre de la sesión (GET /auth/yo,
// POST /auth/cerrar-sesion) y los servicios S-M0-01 de la barra superior (GET /api/clinica y
// GET /api/sedes). M2 no tiene login propio.
import { peticion, PLATAFORMA_URL } from './http';

export interface UsuarioDeSesion {
  usuarioId: string;
  nombre: string;
  clinicaId: string | null;
  roles: string[];
  sedes: string[];
  debeCambiarContrasena: boolean;
}

// Respuesta de POST /auth/token de M0.
export interface RespuestaToken {
  tokenAcceso: string;
  tipo: string;
  expiraEn: number | string;
  usuario: UsuarioDeSesion;
}

// Respuesta de GET /auth/yo de M0.
export interface DatosUsuario {
  usuarioId: string;
  nombre: string;
  email: string;
  clinicaId: string | null;
  roles: string[];
  sedes: string[];
  zonaHoraria: string;
  debeCambiarContrasena: boolean;
}

// Canje del código del inicio de sesión único por el token de esta app.
export function canjearCodigoDeAutorizacion(codigo: string): Promise<RespuestaToken> {
  return peticion<RespuestaToken>('/auth/token', {
    method: 'POST',
    body: { codigo },
    sinSesion: true,
    baseUrl: PLATAFORMA_URL,
  });
}

export function obtenerYo(token?: string): Promise<DatosUsuario> {
  return peticion<DatosUsuario>('/auth/yo', { token, baseUrl: PLATAFORMA_URL });
}

// Revoca la sesión de navegador de M0: el siguiente acceso a cualquier módulo pide la clave.
export function cerrarSesionEnServidor(): Promise<void> {
  return peticion<void>('/auth/cerrar-sesion', { method: 'POST', baseUrl: PLATAFORMA_URL });
}

export interface DatosClinica {
  clinicaId: string;
  nombreComercial: string;
  razonSocial: string;
  nit: string;
  zonaHoraria: string;
  plan: string;
}

export function consultarClinicaActual(): Promise<DatosClinica> {
  return peticion<DatosClinica>('/api/clinica', { baseUrl: PLATAFORMA_URL });
}

// GET /api/sedes (S-M0-01): las sedes de la clínica del usuario. `telefono` es string o null.
export interface SedePlataforma {
  sedeId: string;
  nombre: string;
  ciudad: string;
  direccion: string;
  telefono: string | null;
  activa: boolean;
}

export function consultarSedesActivas(): Promise<{ items: SedePlataforma[] }> {
  return peticion<{ items: SedePlataforma[] }>('/api/sedes', {
    consulta: { activa: true },
    baseUrl: PLATAFORMA_URL,
  });
}
