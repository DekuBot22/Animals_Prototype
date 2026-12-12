// Feature BASE
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { AuthProvider } from '../../auth/AuthContext';
import { guardarSesion } from '../../auth/session';
import { instalarFetch, sesionDePrueba } from '../../test/helpers';
import { AppLayout } from './AppLayout';

it('Mantiene Mascotas como enlace activo en la historia de una mascota', async () => {
  guardarSesion(sesionDePrueba({ roles: ['VETERINARIO'] }));
  instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
    'GET /api/sedes': { status: 200, body: { items: [] } },
  });
  render(
    <MemoryRouter initialEntries={['/mascotas/m-1/historia']}>
      <AuthProvider>
        <AppLayout />
      </AuthProvider>
    </MemoryRouter>,
  );

  await screen.findByText('Patitas');
  const menu = within(screen.getByRole('navigation', { name: 'Secciones' }));
  expect(menu.getByRole('link', { name: 'Mascotas' })).toHaveAttribute('aria-current', 'page');
});
