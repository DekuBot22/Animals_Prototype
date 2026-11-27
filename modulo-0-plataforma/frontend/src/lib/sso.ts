// Feature M0-001
// Inicio de sesión único (US3). Reutilizable por las apps de M1 a M4:
//   1. Sin sesión, la app manda al usuario a `urlAutorizar(urlDeLaApp, urlDeM0)`.
//   2. M0 devuelve al usuario a la app con `?codigo=...` (o lo lleva primero a su /login).
//   3. La app lee el código con `codigoDeBusqueda(location.search)` y lo canjea con
//      `canjearCodigo(codigo)`, que devuelve el token de la app.
// En M0, `volverA` llega a /login cuando M0 no encontró sesión de navegador.

import { canjearCodigoDeAutorizacion, type RespuestaToken } from '../api/auth';

// Punto único de salida de la página: así las pruebas no dependen de window.location.
export const navegador = {
  ir(url: string): void {
    window.location.assign(url);
  },
};

// Acepta solo una URL absoluta http(s). La lista de apps permitidas la decide el backend
// (APPS_PERMITIDAS → VOLVER_A_NO_PERMITIDO); aquí solo se descarta lo que no es una URL.
export function volverAValido(valor: string | null | undefined): string | null {
  if (!valor) return null;
  try {
    const url = new URL(valor);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

// GET /auth/autorizar?volverA=… (la respuesta es una redirección 302 del backend).
export function urlAutorizar(volverA: string, baseM0 = ''): string {
  return `${baseM0}/auth/autorizar?volverA=${encodeURIComponent(volverA)}`;
}

export function codigoDeBusqueda(busqueda: string): string | null {
  return new URLSearchParams(busqueda).get('codigo') || null;
}

export function canjearCodigo(codigo: string): Promise<RespuestaToken> {
  return canjearCodigoDeAutorizacion(codigo);
}

// Evita el bucle login → autorizar → login cuando la cookie de navegador venció pero el token
// guardado en la pestaña sigue vigente: un segundo intento seguido para la misma URL no redirige.
const CLAVE_INTENTO = 'vet.m0.sso.intento';
const VENTANA_MS = 15_000;

export function intentoReciente(volverA: string, ahora = Date.now()): boolean {
  try {
    const crudo = sessionStorage.getItem(CLAVE_INTENTO);
    if (!crudo) return false;
    const intento = JSON.parse(crudo) as { volverA: string; en: number };
    return intento.volverA === volverA && ahora - intento.en < VENTANA_MS;
  } catch {
    return false;
  }
}

export function continuarEnApp(volverA: string, ahora = Date.now()): void {
  try {
    sessionStorage.setItem(CLAVE_INTENTO, JSON.stringify({ volverA, en: ahora }));
  } catch {
    // Sin almacenamiento: se pierde solo la protección contra el bucle.
  }
  navegador.ir(urlAutorizar(volverA));
}

export function limpiarIntento(): void {
  try {
    sessionStorage.removeItem(CLAVE_INTENTO);
  } catch {
    // Nada que limpiar.
  }
}
