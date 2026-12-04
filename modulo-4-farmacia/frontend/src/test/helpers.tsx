// Feature BASE
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../auth/AuthContext';
import { guardarSesion, Sesion } from '../auth/session';

export interface PeticionFalsa {
  method: string;
  /** Origen al que se llamó (`http://localhost` = el backend de M4 por el proxy; M0 lleva su URL). */
  origen: string;
  credentials?: string;
  path: string;
  query: URLSearchParams;
  body: any;
  headers: Record<string, string>;
}
export type RespuestaFalsa = { status: number; body?: unknown };
export type Ruta = RespuestaFalsa | ((p: PeticionFalsa) => RespuestaFalsa);

export function error(
  status: number,
  codigoError: string,
  mensaje: string,
  detalles: unknown[] = [],
): RespuestaFalsa {
  return {
    status,
    body: { codigoError, mensaje, fecha: '', ruta: '', correlacionId: 'c-1', detalles },
  };
}

// fetch simulado: las rutas se indican como "METHOD /ruta"; lo no declarado responde 404.
export function instalarFetch(rutas: Record<string, Ruta>) {
  const llamadas: PeticionFalsa[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://localhost');
    const headers = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>),
    );
    const peticion: PeticionFalsa = {
      method: init?.method ?? 'GET',
      origen: String(input).startsWith('http') ? url.origin : 'http://localhost',
      credentials: init?.credentials,
      path: url.pathname,
      query: url.searchParams,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      headers,
    };
    llamadas.push(peticion);
    const ruta = rutas[`${peticion.method} ${peticion.path}`];
    const r =
      typeof ruta === 'function'
        ? ruta(peticion)
        : (ruta ?? error(404, 'NO_ENCONTRADO', 'No existe.'));
    if (r.status === 204) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
  });
  return llamadas;
}

export function sesionDePrueba(parcial: Partial<Sesion> = {}): Sesion {
  return {
    token: 'token-de-prueba',
    expiraEn: Date.now() + 60 * 60 * 1000,
    usuarioId: 'u-1',
    nombre: 'Ana Admin',
    email: 'ana@clinica.co',
    clinicaId: 'c-1',
    roles: ['ADMIN_CLINICA'],
    sedes: ['s-1'],
    zonaHoraria: 'America/Bogota',
    debeCambiarContrasena: false,
    ...parcial,
  };
}

export function renderizarApp(ruta: string, sesion?: Sesion | null) {
  if (sesion) guardarSesion(sesion);
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}
