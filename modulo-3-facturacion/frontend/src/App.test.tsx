// Feature BASE
// Feature M3-001
// Feature M3-011
// Feature M3-008
import { render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { AuthProvider } from './auth/AuthContext';
import { navegador, recordarDestino } from './lib/sso';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from './test/helpers';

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
    renderizarApp('/', null);
    expect(await screen.findByText('Llevándolo al inicio de sesión…')).toBeInTheDocument();
    expect(ir).toHaveBeenCalledTimes(1);
    expect(String(ir.mock.calls[0][0])).toContain('/auth/autorizar?volverA=');
  });

  it('con ?codigo canjea en POST /auth/token y vuelve a la ruta pedida', async () => {
    const destino = '/configuracion/facturacion?origen=prueba';
    const llamadas = instalarFetch({
      ...sinSedes,
      'POST /auth/token': { status: 200, body: respuestaToken() },
      'GET /auth/yo': { status: 200, body: yo() },
      'GET /admin/configuracion-fiscal': error(
        404,
        'CONFIGURACION_FISCAL_NO_ENCONTRADA',
        'La clínica aún no tiene datos del emisor configurados.',
      ),
      'GET /admin/impuestos': { status: 200, body: { items: [] } },
      'GET /admin/numeraciones': { status: 200, body: { items: [] } },
    });
    recordarDestino(destino);

    render(
      <MemoryRouter initialEntries={['/acceso?codigo=cod-1']}>
        <AuthProvider>
          <App />
          <Ubicacion />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(destino)).toBeInTheDocument();
    expect(await screen.findByText('Aún no hay datos del emisor')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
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
    sessionStorage.setItem('vet.m3.sso.intento', JSON.stringify({ en: Date.now() }));
    renderizarApp('/acceso', null);
    expect(await screen.findByText('No se pudo iniciar sesión')).toBeInTheDocument();
    expect(ir).not.toHaveBeenCalled();
  });

  it('con sesión y sin pantallas, muestra el aviso y el menú vacío', async () => {
    instalarFetch(sinSedes);
    renderizarApp('/', sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Sin pantallas en Facturación')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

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

it.each([
  ['CAJERO', 'Mi caja', '/caja', 'Arqueos de caja', '/caja/arqueos'],
  ['CAJERO', 'Venta de mostrador', '/caja/venta', 'Arqueos de caja', '/caja/arqueos'],
  ['ADMIN_CLINICA', 'Arqueos de caja', '/caja/arqueos', 'Venta de mostrador', '/caja/venta'],
  ['ADMIN_CLINICA', 'Arqueos de caja', '/caja/arqueos', 'Mi caja', '/caja'],
])(
  'El menú y el acceso directo a caja respetan el rol %s',
  async (rol, propia, ruta, ajena, denegada) => {
    const llamadas = instalarFetch(sinSedes);
    renderizarApp(denegada, sesionDePrueba({ roles: [rol] }));
    expect(await screen.findByRole('link', { name: propia })).toHaveAttribute('href', ruta);
    expect(screen.queryByRole('link', { name: ajena })).toBeNull();
    expect(llamadas.some((p) => p.path.startsWith('/api/cajas/sesiones'))).toBe(false);
  },
);
