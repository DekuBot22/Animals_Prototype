// Feature BASE
// Feature M4-001
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from './test/helpers';
import { navegador } from './lib/sso';

const sinSedes = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('acceso con inicio de sesión único', () => {
  it('sin sesión lleva a M0 (/auth/autorizar) y no muestra pantallas de la app', async () => {
    instalarFetch({});
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    renderizarApp('/configuracion/proveedores', null);
    expect(await screen.findByText('Llevándolo al inicio de sesión…')).toBeInTheDocument();
    expect(ir).toHaveBeenCalledTimes(1);
    expect(String(ir.mock.calls[0][0])).toContain('/auth/autorizar?volverA=');
  });

  it('con ?codigo canjea en POST /auth/token y vuelve a la pantalla pedida', async () => {
    const llamadas = instalarFetch({
      ...sinSedes,
      'POST /auth/token': { status: 200, body: respuestaToken() },
      'GET /auth/yo': { status: 200, body: yo() },
      'GET /api/proveedores': { status: 200, body: { items: [] } },
    });
    sessionStorage.setItem('vet.m4.sso.destino', '/configuracion/proveedores');
    renderizarApp('/acceso?codigo=cod-1', null);
    expect(await screen.findByRole('heading', { name: 'Proveedores' })).toBeInTheDocument();
    const canje = llamadas.find((l) => l.path === '/auth/token')!;
    expect(canje.body).toEqual({ codigo: 'cod-1' });
    expect(canje.origen).toBe('http://localhost:3000');
  });

  it('un código rechazado muestra el error y permite volver a intentar', async () => {
    instalarFetch({ 'POST /auth/token': error(401, 'CODIGO_INVALIDO', 'El código no es válido.') });
    renderizarApp('/acceso?codigo=malo', null);
    expect(await screen.findByText('El código no es válido.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iniciar sesión de nuevo' })).toBeInTheDocument();
  });

  it('si M0 devuelve sin código dos veces seguidas no redirige otra vez (sin bucle)', async () => {
    instalarFetch({});
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    sessionStorage.setItem('vet.m4.sso.intento', JSON.stringify({ en: Date.now() }));
    renderizarApp('/acceso', null);
    expect(await screen.findByText('No se pudo iniciar sesión')).toBeInTheDocument();
    expect(ir).not.toHaveBeenCalled();
  });

  it('un rol sin pantallas en M4 ve el aviso en lugar de una pantalla', async () => {
    instalarFetch(sinSedes);
    renderizarApp('/', sesionDePrueba({ roles: ['CAJERO'] }));
    expect(await screen.findByText('Sin pantallas en Farmacia')).toBeInTheDocument();
  });

  it('una pantalla de administrador con otro rol responde Sin permiso', async () => {
    instalarFetch(sinSedes);
    renderizarApp('/configuracion/proveedores', sesionDePrueba({ roles: ['CAJERO'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
  });
});

function yo() {
  return {
    usuarioId: 'u-1',
    nombre: 'Ana Admin',
    email: 'ana@clinica.co',
    clinicaId: 'c-1',
    roles: ['ADMIN_CLINICA'],
    sedes: ['s-1'],
    zonaHoraria: 'America/Bogota',
    debeCambiarContrasena: false,
  };
}

function respuestaToken() {
  return { tokenAcceso: 'a.b.c', tipoToken: 'Bearer', expiraEn: 3600, usuario: yo() };
}
