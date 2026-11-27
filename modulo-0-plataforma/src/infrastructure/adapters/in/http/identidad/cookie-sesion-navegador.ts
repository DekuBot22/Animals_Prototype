// Feature M0-001
// Cookie `vet_sso` de la sesión de navegador (NFR-001): `httpOnly` (las páginas no la leen),
// `Secure` (no viaja por conexiones no seguras; los navegadores la aceptan en localhost) y
// `SameSite=Lax` (llega en la navegación de `/auth/autorizar`, no en peticiones de otros sitios).
import type { Request, Response } from 'express';

export const NOMBRE_COOKIE_SSO = 'vet_sso';

const OPCIONES_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
} as const;

export function leerCookie(req: Request, nombre: string): string | undefined {
  const cabecera = req.headers.cookie;
  if (!cabecera) return undefined;
  for (const parte of cabecera.split(';')) {
    const igual = parte.indexOf('=');
    if (igual === -1) continue;
    if (parte.slice(0, igual).trim() !== nombre) continue;
    const valor = parte.slice(igual + 1).trim();
    try {
      return decodeURIComponent(valor);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function fijarCookieSesion(res: Response, sesionId: string, expiraEn: Date): void {
  res.cookie(NOMBRE_COOKIE_SSO, sesionId, { ...OPCIONES_BASE, expires: expiraEn });
}

export function borrarCookieSesion(res: Response): void {
  res.clearCookie(NOMBRE_COOKIE_SSO, OPCIONES_BASE);
}
