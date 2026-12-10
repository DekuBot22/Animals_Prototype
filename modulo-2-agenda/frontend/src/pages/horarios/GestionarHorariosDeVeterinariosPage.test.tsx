// Feature M2-001
// Feature M2-005
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { RUTA_HORARIOS } from '../../lib/roles';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
import { fechaBloqueo } from './fecha-bloqueo';

const veterinario = {
  veterinarioId: 'vet-1',
  nombre: 'Dra. Gómez',
  sedes: ['s-1', 's-2'],
  activoEnM0: true,
  version: 1,
  franjas: [{ sedeId: 's-1', diaSemana: 1, horaInicio: '08:00', horaFin: '12:00' }],
};
const copiar = {
  origen: 'COPIA_LOCAL',
  sincronizadoEn: '2026-12-08T15:00:00Z',
  sedes: [
    { sedeId: 's-1', nombre: 'Centro', activa: true },
    { sedeId: 's-2', nombre: 'Norte', activa: true },
  ],
  items: [veterinario],
};
const rutas: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
  'GET /admin/veterinarios': { status: 200, body: { ...copiar, origen: 'PLATAFORMA' } },
  'GET /admin/bloqueos': { status: 200, body: { items: [] } },
  'POST /admin/plataforma/sincronizar': {
    status: 200,
    body: {
      clinica: { zonaHoraria: 'America/Bogota' },
      sedes: copiar.sedes,
    },
  },
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

function abrir(simuladas: Record<string, Ruta> = {}) {
  const llamadas = instalarFetch({ ...rutas, ...simuladas });
  renderizarApp(RUTA_HORARIOS, sesionDePrueba());
  return llamadas;
}

it('carga horarios y sincroniza con Agenda al abrir la pantalla', async () => {
  const llamadas = abrir();
  expect(screen.getByText('Cargando horarios…')).toBeInTheDocument();
  expect(await screen.findByRole('combobox', { name: 'Veterinario' })).toHaveValue('vet-1');
  expect(screen.getByRole('link', { name: 'Horarios de veterinarios' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Sede' })).toHaveDisplayValue('Centro');
  expect(llamadas).toContainEqual(
    expect.objectContaining({
      method: 'POST',
      path: '/admin/plataforma/sincronizar',
      origen: 'http://localhost',
    }),
  );
});

it('un usuario de recepción no ve la pantalla ni hace peticiones de administración', async () => {
  const llamadas = instalarFetch(rutas);
  renderizarApp(RUTA_HORARIOS, sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
  expect(await screen.findByRole('heading', { name: 'Agendar cita' })).toBeInTheDocument();
  expect(llamadas.some((llamada) => llamada.path.startsWith('/admin/'))).toBe(false);
});

it('muestra el estado vacío si no hay veterinarios', async () => {
  abrir({
    'GET /admin/veterinarios': {
      status: 200,
      body: { ...copiar, origen: 'PLATAFORMA', items: [] },
    },
  });
  expect(
    await screen.findByText('Sin veterinarios con horarios para configurar'),
  ).toBeInTheDocument();
});

it('usa la copia local, informa su fecha y permite registrar un bloqueo aunque M0 esté caído', async () => {
  const llamadas = abrir({
    'GET /admin/veterinarios': { status: 200, body: copiar },
    'POST /admin/plataforma/sincronizar': error(
      424,
      'PLATAFORMA_NO_DISPONIBLE',
      'Plataforma no respondió.',
    ),
    'POST /admin/bloqueos': { status: 201, body: { bloqueoId: 'bloqueo-1' } },
    'DELETE /admin/bloqueos/bloqueo-1': { status: 204 },
  });
  expect(await screen.findByText('Está viendo datos guardados')).toBeInTheDocument();
  expect(screen.getByText(/08 dic 2026 · 10:00/)).toBeInTheDocument();
  expect(screen.getByText('Lunes, 08:00–12:00, Centro')).toBeInTheDocument();
  expect(screen.queryByText(/Sede s-1/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar franjas' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Inicio del bloqueo/), {
    target: { value: '2026-12-20T09:30' },
  });
  fireEvent.change(screen.getByLabelText(/Fin del bloqueo/), {
    target: { value: '2026-12-27T10:00' },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Registrar bloqueo' }));
  const quitar = await screen.findByRole('button', { name: /Quitar bloqueo de Vacaciones/ });
  expect(
    llamadas.find((llamada) => llamada.method === 'POST' && llamada.path === '/admin/bloqueos')
      ?.body,
  ).toMatchObject({
    inicio: '2026-12-20T14:30:00.000Z',
    fin: '2026-12-27T15:00:00.000Z',
    motivo: 'VACACIONES',
  });
  await userEvent.click(quitar);
  expect(await screen.findByText('Sin bloqueos registrados')).toBeInTheDocument();
});

it('muestra citas que impiden bloquear y el mensaje legible de la API', async () => {
  abrir({
    'POST /admin/bloqueos': {
      status: 409,
      body: {
        codigoError: 'CITAS_EN_BLOQUEO',
        mensaje: 'Hay citas activas en ese rango; reprográmelas antes de bloquear.',
        citas: [{ citaId: 'cita-1', inicio: '2026-12-21T14:00:00Z', mascotaNombre: 'Luna' }],
      },
    },
  });
  await screen.findByRole('button', { name: 'Registrar bloqueo' });
  fireEvent.change(screen.getByLabelText(/Inicio del bloqueo/), {
    target: { value: '2026-12-20T09:30' },
  });
  fireEvent.change(screen.getByLabelText(/Fin del bloqueo/), {
    target: { value: '2026-12-27T10:00' },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Registrar bloqueo' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Hay citas activas en ese rango; reprográmelas antes de bloquear.',
  );
  expect(screen.getByText('Luna · 21 dic 2026 · 09:00')).toBeInTheDocument();
});

it('recarga las franjas al recibir VERSION_EN_CONFLICTO y conserva el mensaje de la API', async () => {
  const mensaje = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
  let version = 1;
  const llamadas = abrir({
    'GET /admin/veterinarios': () => ({
      status: 200,
      body: {
        ...copiar,
        origen: 'PLATAFORMA',
        items: [
          {
            ...veterinario,
            version,
            franjas: [{ ...veterinario.franjas[0], horaFin: version === 1 ? '12:00' : '11:00' }],
          },
        ],
      },
    }),
    'PUT /admin/veterinarios/vet-1/franjas': () => {
      version = 2;
      return error(409, 'VERSION_EN_CONFLICTO', mensaje);
    },
  });
  await userEvent.selectOptions(
    await screen.findByRole('combobox', { name: 'Hora de fin' }),
    '24:00',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Guardar franjas' }));
  expect(await screen.findByText(mensaje)).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Hora de fin' })).toHaveValue('11:00'),
  );
  expect(llamadas.find((llamada) => llamada.method === 'PUT')?.body).toEqual({
    franjas: [{ ...veterinario.franjas[0], horaFin: '24:00' }],
    version: 1,
  });
});

it('muestra al retirado en solo lectura y permite quitar todas sus franjas', async () => {
  const llamadas = abrir({
    'GET /admin/veterinarios': {
      status: 200,
      body: { ...copiar, origen: 'PLATAFORMA', items: [{ ...veterinario, activoEnM0: false }] },
    },
    'PUT /admin/veterinarios/vet-1/franjas': {
      status: 200,
      body: {
        version: 2,
        citasFueraDeHorario: [
          { citaId: 'cita-1', inicio: '2026-12-21T09:00:00-05:00', mascotaNombre: 'Luna' },
        ],
      },
    },
  });
  expect(await screen.findByText('Veterinario inactivo en M0')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar franjas' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Agregar franja' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Quitar todas las franjas' }));
  expect(await screen.findByText('Sin franjas semanales')).toBeInTheDocument();
  expect(screen.getByText('Luna · 21 dic 2026 · 09:00')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Quitar todas las franjas' }),
  ).not.toBeInTheDocument();
  expect(llamadas.find((llamada) => llamada.method === 'PUT')).toMatchObject({
    path: '/admin/veterinarios/vet-1/franjas',
    body: { franjas: [], version: 1 },
  });
});

it('oculta Quitar todas las franjas para un retirado cuando muestra la copia local', async () => {
  abrir({
    'GET /admin/veterinarios': {
      status: 200,
      body: { ...copiar, items: [{ ...veterinario, activoEnM0: false }] },
    },
    'POST /admin/plataforma/sincronizar': error(
      424,
      'PLATAFORMA_NO_DISPONIBLE',
      'Plataforma no respondió.',
    ),
  });
  expect(await screen.findByText('Veterinario inactivo en M0')).toBeInTheDocument();
  expect(screen.getByText('Lunes, 08:00–12:00, Centro')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Quitar todas las franjas' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar franjas' })).not.toBeInTheDocument();
});

it('interpreta el cambio de hora en la zona de la clínica', () => {
  expect(fechaBloqueo('2026-03-08T02:30', 'America/New_York')).toBeNull();
  expect(fechaBloqueo('2026-11-01T01:30', 'America/New_York')).toBe('2026-11-01T05:30:00.000Z');
});
