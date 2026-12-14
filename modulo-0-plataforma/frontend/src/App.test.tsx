// Feature M0-001
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from './test/helpers';

describe('App: sesión y menú por rol', () => {
  it('sin sesión lleva al login', async () => {
    renderizarApp('/usuarios');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it('el superadministrador ve solo Clínicas suscritas', async () => {
    instalarFetch({
      'GET /admin/clinicas': {
        status: 200,
        body: { items: [], pagina: 1, tamanoPagina: 20, total: 0 },
      },
    });
    renderizarApp('/', sesionDePrueba({ roles: ['SUPERADMIN'], clinicaId: null, sedes: [] }));
    expect(await screen.findByRole('heading', { name: 'Clínicas suscritas' })).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'Secciones' });
    expect(menu).toHaveTextContent('Clínicas suscritas');
    expect(menu).not.toHaveTextContent('Usuarios y roles');
  });

  it('el administrador ve Mi clínica y Usuarios, y no puede abrir /admin/clinicas', async () => {
    instalarFetch({
      'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'BASICO' } },
    });
    renderizarApp('/admin/clinicas', sesionDePrueba());
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'Secciones' });
    expect(menu).toHaveTextContent('Mi clínica y sedes');
    expect(menu).toHaveTextContent('Usuarios y roles');
    expect(await screen.findByText('Patitas')).toBeInTheDocument();
  });

  it('otro rol ve el aviso de que no tiene pantallas', async () => {
    instalarFetch({
      'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'BASICO' } },
    });
    renderizarApp('/', sesionDePrueba({ roles: ['CAJERO'] }));
    expect(await screen.findByText('Sin pantallas en la plataforma')).toBeInTheDocument();
  });

  it('NO_AUTENTICADO cierra la sesión, avisa en el login y no se rompe', async () => {
    instalarFetch({
      'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'BASICO' } },
      'GET /admin/usuarios': error(
        401,
        'NO_AUTENTICADO',
        'Su sesión no es válida o venció; inicie sesión de nuevo.',
      ),
      'GET /admin/sedes': error(
        401,
        'NO_AUTENTICADO',
        'Su sesión no es válida o venció; inicie sesión de nuevo.',
      ),
    });
    renderizarApp('/usuarios', sesionDePrueba());
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(
      screen.getByText('Su sesión no es válida o venció; inicie sesión de nuevo.'),
    ).toBeInTheDocument();
    expect(sessionStorage.getItem('vet.m0.sesion')).toBeNull();
  });

  it('cerrar sesión llama a POST /auth/cerrar-sesion y vuelve al login', async () => {
    const llamadas = instalarFetch({
      'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'BASICO' } },
      'GET /admin/clinicas': {
        status: 200,
        body: { items: [], pagina: 1, tamanoPagina: 20, total: 0 },
      },
      'POST /auth/cerrar-sesion': { status: 204 },
    });
    renderizarApp('/', sesionDePrueba({ roles: ['SUPERADMIN'], clinicaId: null }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/auth/cerrar-sesion')).toBe(true);
  });
});
