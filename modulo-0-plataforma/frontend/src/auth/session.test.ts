// Feature M0-001
import { describe, expect, it } from 'vitest';
import type { RespuestaToken } from '../api/auth';
import { cargarSesion, estaVencida, guardarSesion, sesionDesdeToken } from './session';

function jwt(claims: Record<string, unknown>): string {
  const b = (v: unknown) =>
    btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b({ alg: 'RS256' })}.${b(claims)}.firma`;
}
const usuario = {
  usuarioId: 'u',
  nombre: 'Ana',
  clinicaId: 'c',
  roles: ['ADMIN_CLINICA'],
  sedes: ['s'],
  debeCambiarContrasena: false,
};
const respuesta = (token: string, expiraEn: number | string = 3600): RespuestaToken => ({
  tokenAcceso: token,
  tipo: 'Bearer',
  expiraEn,
  usuario,
});

describe('sesión', () => {
  it('toma exp y zonaHoraria del token', () => {
    const s = sesionDesdeToken(respuesta(jwt({ exp: 2_000_000_000, zonaHoraria: 'America/Lima' })));
    expect(s.expiraEn).toBe(2_000_000_000_000);
    expect(s.zonaHoraria).toBe('America/Lima');
  });

  it('GET /auth/yo completa correo y zona; expiraEn acepta segundos, ms e ISO', () => {
    const yo = { ...usuario, email: 'ana@x.co', zonaHoraria: 'America/Bogota' };
    expect(sesionDesdeToken(respuesta('x'), yo).email).toBe('ana@x.co');
    expect(sesionDesdeToken(respuesta('x', 60), undefined, 1000).expiraEn).toBe(61_000);
    expect(sesionDesdeToken(respuesta('x', 1_900_000_000_000)).expiraEn).toBe(1_900_000_000_000);
    expect(sesionDesdeToken(respuesta('x', '2030-01-01T00:00:00Z')).expiraEn).toBe(
      Date.parse('2030-01-01T00:00:00Z'),
    );
  });

  it('un superadministrador no tiene clínica', () => {
    const s = sesionDesdeToken({
      ...respuesta('x'),
      usuario: { ...usuario, clinicaId: null, roles: ['SUPERADMIN'], sedes: [] },
    });
    expect(s.clinicaId).toBeNull();
  });

  it('guarda y recupera; una vencida no se recupera; no hay contraseñas en el almacenamiento', () => {
    const s = sesionDesdeToken(respuesta(jwt({ exp: 4_000_000_000 })));
    guardarSesion(s);
    expect(cargarSesion()).toEqual(s);
    expect(JSON.stringify(sessionStorage).toLowerCase()).not.toContain('contrasena":"');
    guardarSesion({ ...s, expiraEn: Date.now() - 1 });
    expect(cargarSesion()).toBeNull();
    expect(estaVencida(s)).toBe(false);
    guardarSesion(null);
    expect(cargarSesion()).toBeNull();
  });
});
