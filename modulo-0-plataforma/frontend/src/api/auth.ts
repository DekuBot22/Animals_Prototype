// Feature M0-001
import { peticion } from './http';

export interface UsuarioDeLogin {
  usuarioId: string;
  nombre: string;
  clinicaId: string | null;
  roles: string[];
  sedes: string[];
  debeCambiarContrasena: boolean;
}

// Respuesta de POST /auth/login y de POST /auth/token.
export interface RespuestaToken {
  tokenAcceso: string;
  tipo: string;
  expiraEn: number | string;
  usuario: UsuarioDeLogin;
}

// Respuesta de GET /auth/yo.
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

export function iniciarSesion(email: string, contrasena: string): Promise<RespuestaToken> {
  return peticion<RespuestaToken>('/auth/login', {
    method: 'POST',
    body: { email, contrasena },
    sinSesion: true,
  });
}

export function obtenerYo(token?: string): Promise<DatosUsuario> {
  return peticion<DatosUsuario>('/auth/yo', { token });
}

export function cerrarSesionEnServidor(): Promise<void> {
  return peticion<void>('/auth/cerrar-sesion', { method: 'POST' });
}

export function cambiarContrasena(datos: {
  contrasenaActual: string;
  contrasenaNueva: string;
}): Promise<void> {
  return peticion<void>('/auth/cambiar-contrasena', { method: 'POST', body: datos });
}

// Canje del código del inicio de sesión único por el token de la app (US3).
export function canjearCodigoDeAutorizacion(codigo: string): Promise<RespuestaToken> {
  return peticion<RespuestaToken>('/auth/token', {
    method: 'POST',
    body: { codigo },
    sinSesion: true,
  });
}
