// Feature BASE
// Inicio de sesión único con M0 (M2 no tiene login propio):
//   1. Sin sesión, la app manda al usuario a `urlAutorizar(urlDeAcceso, PLATAFORMA_URL)`, con
//      `volverA` apuntando a su propia ruta `/acceso` (el origen debe estar en APPS_PERMITIDAS de M0).
//   2. M0 devuelve al usuario a `/acceso?codigo=...` (o lo lleva primero a su pantalla de login).
//   3. La app lee el código con `codigoDeBusqueda(location.search)` y lo canjea con
//      `canjearCodigo(codigo)` (POST /auth/token de M0), que devuelve el token de la app.
import { canjearCodigoDeAutorizacion, type RespuestaToken } from '../api/plataforma';
import { PLATAFORMA_URL } from '../api/http';

export const RUTA_DE_ACCESO = '/acceso';

// Punto único de salida de la página: así las pruebas no dependen de window.location.
export const navegador = {
  ir(url: string): void {
    window.location.assign(url);
  },
  origen(): string {
    return window.location.origin;
  },
};

// GET /auth/autorizar?volverA=… (la respuesta es una redirección 302 del backend de M0).
export function urlAutorizar(volverA: string, baseM0 = PLATAFORMA_URL): string {
  return `${baseM0}/auth/autorizar?volverA=${encodeURIComponent(volverA)}`;
}

/** Dirección a la que M0 devuelve al usuario con el código: la ruta de acceso de esta app. */
export function urlDeRetorno(origen = navegador.origen()): string {
  return `${origen}${RUTA_DE_ACCESO}`;
}

export function codigoDeBusqueda(busqueda: string): string | null {
  return new URLSearchParams(busqueda).get('codigo') || null;
}

export function canjearCodigo(codigo: string): Promise<RespuestaToken> {
  return canjearCodigoDeAutorizacion(codigo);
}

// Destino al que volver tras iniciar sesión: solo rutas internas de la app (nunca una URL externa).
const CLAVE_DESTINO = 'vet.m2.sso.destino';

export function rutaInternaValida(valor: string | null | undefined): string | null {
  if (!valor || !valor.startsWith('/') || valor.startsWith('//') || valor.includes('\\'))
    return null;
  return valor === RUTA_DE_ACCESO ? null : valor;
}

export function recordarDestino(ruta: string): void {
  try {
    const valida = rutaInternaValida(ruta);
    if (valida) sessionStorage.setItem(CLAVE_DESTINO, valida);
  } catch {
    // Sin almacenamiento: se vuelve al inicio.
  }
}

export function tomarDestino(): string {
  try {
    const destino = rutaInternaValida(sessionStorage.getItem(CLAVE_DESTINO));
    sessionStorage.removeItem(CLAVE_DESTINO);
    return destino ?? '/';
  } catch {
    return '/';
  }
}

// Evita el bucle app → autorizar → login → app cuando M0 devuelve al usuario sin código: un segundo
// intento seguido no redirige y se muestra el aviso.
const CLAVE_INTENTO = 'vet.m2.sso.intento';
const VENTANA_MS = 15_000;

export function intentoReciente(ahora = Date.now()): boolean {
  try {
    const crudo = sessionStorage.getItem(CLAVE_INTENTO);
    if (!crudo) return false;
    const intento = JSON.parse(crudo) as { en: number };
    return ahora - intento.en < VENTANA_MS;
  } catch {
    return false;
  }
}

export function irAIniciarSesion(ahora = Date.now()): void {
  try {
    sessionStorage.setItem(CLAVE_INTENTO, JSON.stringify({ en: ahora }));
  } catch {
    // Sin almacenamiento: se pierde solo la protección contra el bucle.
  }
  navegador.ir(urlAutorizar(urlDeRetorno()));
}

export function limpiarIntento(): void {
  try {
    sessionStorage.removeItem(CLAVE_INTENTO);
  } catch {
    // Nada que limpiar.
  }
}
