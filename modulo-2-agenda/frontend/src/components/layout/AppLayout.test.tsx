// Feature BASE
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { AuthProvider } from '../../auth/AuthContext';
import { guardarSesion } from '../../auth/session';
import { instalarFetch, sesionDePrueba } from '../../test/helpers';
import { AppLayout } from './AppLayout';

it('Resalta solo Agendar cita en la ruta nueva y solo Agenda en su propia ruta', async () => {
  guardarSesion(sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
  instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
    'GET /api/sedes': { status: 200, body: { items: [] } },
  });
  render(
    <MemoryRouter initialEntries={['/agenda/nueva']}>
      <AuthProvider>
        <AppLayout />
      </AuthProvider>
    </MemoryRouter>,
  );

  await screen.findByText('Patitas');
  const menu = within(screen.getByRole('navigation', { name: 'Secciones' }));
  const agendarCita = menu.getByRole('link', { name: 'Agendar cita' });
  const agenda = menu.getByRole('link', { name: 'Agenda' });
  expect(menu.getAllByRole('link', { current: 'page' })).toEqual([agendarCita]);

  fireEvent.click(agenda);
  expect(menu.getAllByRole('link', { current: 'page' })).toEqual([agenda]);
});
