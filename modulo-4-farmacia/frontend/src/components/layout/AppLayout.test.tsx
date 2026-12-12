// Feature BASE
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { AuthProvider } from '../../auth/AuthContext';
import { guardarSesion } from '../../auth/session';
import { instalarFetch, sesionDePrueba } from '../../test/helpers';
import { AppLayout } from './AppLayout';

it('Resalta solo Alertas en su ruta y solo Existencias y kardex en Inventario', async () => {
  guardarSesion(sesionDePrueba({ roles: ['AUX_FARMACIA'] }));
  instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
    'GET /api/sedes': { status: 200, body: { items: [] } },
  });
  render(
    <MemoryRouter initialEntries={['/inventario/alertas']}>
      <AuthProvider>
        <AppLayout />
      </AuthProvider>
    </MemoryRouter>,
  );

  await screen.findByText('Patitas');
  const menu = within(screen.getByRole('navigation', { name: 'Secciones' }));
  const alertas = menu.getByRole('link', { name: 'Alertas' });
  const inventario = menu.getByRole('link', { name: 'Existencias y kardex' });
  expect(menu.getAllByRole('link', { current: 'page' })).toEqual([alertas]);

  fireEvent.click(inventario);
  expect(menu.getAllByRole('link', { current: 'page' })).toEqual([inventario]);
});
