// Feature BASE
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthContext';
import { guardarSesion } from '../../auth/session';
import * as roles from '../../lib/roles';
import { instalarFetch, sesionDePrueba } from '../../test/helpers';
import { AppLayout } from './AppLayout';

it('resalta el enlace exacto solo en su ruta, incluso cuando comparte prefijo', async () => {
  vi.spyOn(roles, 'pantallasDe').mockReturnValue([
    { ruta: '/prueba', titulo: 'Sección de prueba', exacta: true, roles: ['RECEPCIONISTA'] },
    { ruta: '/prueba/detalle', titulo: 'Detalle de prueba', roles: ['RECEPCIONISTA'] },
  ]);
  guardarSesion(sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
  instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
    'GET /api/sedes': {
      status: 200,
      body: { items: [{ sedeId: 's-1', nombre: 'Sede Centro', activa: true }] },
    },
  });
  render(
    <MemoryRouter initialEntries={['/prueba/detalle']}>
      <AuthProvider>
        <AppLayout />
      </AuthProvider>
    </MemoryRouter>,
  );

  expect(await screen.findByText('Sede Centro')).toBeInTheDocument();
  expect(screen.getByText('Sede activa')).toBeInTheDocument();
  const menu = within(screen.getByRole('navigation', { name: 'Secciones' }));
  const detalle = menu.getByRole('link', { name: 'Detalle de prueba' });
  const seccion = menu.getByRole('link', { name: 'Sección de prueba' });
  expect(menu.getAllByRole('link', { current: 'page' })).toEqual([detalle]);

  fireEvent.click(seccion);
  expect(menu.getAllByRole('link', { current: 'page' })).toEqual([seccion]);
});
