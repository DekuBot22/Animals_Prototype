// Feature M2-005
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const mascota = {
  mascotaId: 'luna',
  nombre: 'Luna',
  numeroHistoria: 'HC-1',
  estado: 'ACTIVA',
  tutor: { nombre: 'Ana' },
};
const veterinario = { veterinarioId: 'vet-1', nombre: 'Dra. Gómez' };
const servicio = { servicioId: 'consulta', nombre: 'Consulta', duracionMin: 30 };
const espacio = {
  inicio: '2026-12-21T10:00:00-05:00',
  fin: '2026-12-21T10:30:00-05:00',
  veterinarioId: veterinario.veterinarioId,
  veterinarioNombre: veterinario.nombre,
};
const url = '/agenda/nueva';

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

function preparar(
  extra: Record<string, Ruta> = {},
  roles = ['RECEPCIONISTA'],
  pausaCatalogo?: Promise<void>,
) {
  const llamadas = instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
    'GET /api/sedes': {
      status: 200,
      body: { items: [{ sedeId: 's-1', nombre: 'Centro', activa: true }] },
    },
    'GET /api/veterinarios': { status: 200, body: { items: [veterinario] } },
    'GET /api/pacientes/mascotas': {
      status: 200,
      body: { items: [mascota], pagina: 1, tamanoPagina: 20, total: 1 },
    },
    'GET /api/pacientes/servicios': { status: 200, body: { items: [servicio] } },
    'GET /api/disponibilidad': { status: 200, body: { duracionMin: 30, espacios: [espacio] } },
    'POST /api/citas': {
      status: 201,
      body: {
        citaId: 'c-1',
        estado: 'PROGRAMADA',
        inicio: espacio.inicio,
        fin: espacio.fin,
        version: 1,
      },
    },
    'POST /api/citas/urgencias': {
      status: 201,
      body: { citaId: 'c-2', tipo: 'URGENCIA', estado: 'EN_SALA', version: 1 },
    },
    ...extra,
  });
  if (pausaCatalogo) {
    const fetchFalso = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (String(input).endsWith('/api/pacientes/servicios')) await pausaCatalogo;
      return fetchFalso(input, init);
    });
  }
  renderizarApp(url, sesionDePrueba({ roles, zonaHoraria: 'America/New_York' }));
  return { llamadas, usuario: userEvent.setup() };
}

async function buscar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(await screen.findByRole('searchbox'), 'Lu');
  await usuario.click(screen.getByRole('button', { name: 'Buscar mascota' }));
  await usuario.click(await screen.findByRole('button', { name: 'Elegir a Luna' }));
}

async function consultar(usuario: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('option', { name: 'Consulta · 30 min' });
  await usuario.selectOptions(
    screen.getByRole('combobox', { name: 'Servicio' }),
    servicio.servicioId,
  );
  fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: '2026-12-21' } });
  await usuario.click(screen.getByRole('button', { name: 'Consultar espacios' }));
}

it('Presenta la carga de servicios, el estado vacío y los enlaces de registro a Pacientes', async () => {
  let liberar!: () => void;
  const pausa = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  preparar(
    { 'GET /api/pacientes/servicios': { status: 200, body: { items: [] } } },
    undefined,
    pausa,
  );
  try {
    expect(await screen.findByText('Cargando servicios…')).toBeInTheDocument();
  } finally {
    liberar();
  }
  expect(await screen.findByText('No hay servicios agendables.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Registrar mascota en Pacientes' })).toHaveAttribute(
    'href',
    'http://localhost:5171/mascotas',
  );
  expect(screen.getByRole('link', { name: 'Registrar tutor en Pacientes' })).toHaveAttribute(
    'href',
    'http://localhost:5171/tutores',
  );
});

it('Muestra el mensaje de error del catálogo y permite reintentar', async () => {
  let intentos = 0;
  preparar({
    'GET /api/pacientes/servicios': () =>
      ++intentos === 1
        ? error(424, 'PACIENTES_NO_DISPONIBLE', 'Pacientes no respondió a tiempo.')
        : { status: 200, body: { items: [servicio] } },
  });
  expect(await screen.findByText('Pacientes no respondió a tiempo.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByRole('option', { name: 'Consulta · 30 min' })).toBeInTheDocument();
});

it('Muestra el vacío de disponibilidad después de consultar', async () => {
  const { usuario } = preparar({
    'GET /api/disponibilidad': { status: 200, body: { duracionMin: 30, espacios: [] } },
  });
  await consultar(usuario);
  expect(
    await screen.findByText('No hay espacios disponibles para esa fecha.'),
  ).toBeInTheDocument();
});

it('Consulta espacios, conserva el instante elegido y agenda con sede activa', async () => {
  const { usuario, llamadas } = preparar();
  await buscar(usuario);
  await consultar(usuario);
  await usuario.click(await screen.findByRole('radio', { name: '10:00–10:30 · Dra. Gómez' }));
  await usuario.type(screen.getByLabelText('Notas'), 'En ayunas');
  await usuario.click(screen.getByRole('button', { name: 'Confirmar cita' }));
  expect(await screen.findByText('Luna · 21 dic 2026 · 10:00')).toBeInTheDocument();
  const consulta = llamadas.find((l) => l.path === '/api/disponibilidad');
  expect(consulta?.headers['X-Sede-Id']).toBe('s-1');
  expect(Object.fromEntries(consulta!.query)).toEqual({
    fecha: '2026-12-21',
    servicioId: 'consulta',
  });
  expect(llamadas.find((l) => l.path === '/api/citas')).toMatchObject({
    headers: { 'X-Sede-Id': 's-1' },
    body: {
      mascotaId: 'luna',
      servicioId: 'consulta',
      veterinarioId: 'vet-1',
      inicio: espacio.inicio,
      notas: 'En ayunas',
    },
  });
});

it('Presenta la zona de la clínica aunque el espacio use otro offset', async () => {
  const { usuario } = preparar({
    'GET /api/disponibilidad': {
      status: 200,
      body: {
        duracionMin: 30,
        espacios: [{ ...espacio, inicio: '2026-12-21T15:00:00Z', fin: '2026-12-21T15:30:00Z' }],
      },
    },
  });
  await consultar(usuario);
  expect(
    await screen.findByRole('radio', { name: '10:00–10:30 · Dra. Gómez' }),
  ).toBeInTheDocument();
});

it('Muestra el rechazo y recarga disponibilidad ante VERSION_EN_CONFLICTO', async () => {
  const mensaje = 'El registro cambió. Recargue e intente de nuevo.';
  const { usuario, llamadas } = preparar({
    'POST /api/citas': error(409, 'VERSION_EN_CONFLICTO', mensaje),
  });
  await buscar(usuario);
  await consultar(usuario);
  await usuario.click(await screen.findByRole('radio'));
  await usuario.click(screen.getByRole('button', { name: 'Confirmar cita' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
  await waitFor(() =>
    expect(llamadas.filter((l) => l.path === '/api/disponibilidad')).toHaveLength(2),
  );
  expect(await screen.findByRole('radio')).not.toBeChecked();
});

it.each([['RECEPCIONISTA'], ['VETERINARIO'], ['ADMIN_CLINICA']])(
  '%s puede registrar una urgencia sin veterinario',
  async (rol) => {
    const { usuario, llamadas } = preparar({}, [rol]);
    if (rol === 'VETERINARIO') {
      expect(
        await screen.findByRole('heading', { name: 'Registrar urgencia' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cita programada' })).not.toBeInTheDocument();
    } else {
      await usuario.click(await screen.findByRole('button', { name: 'Urgencia' }));
    }
    await buscar(usuario);
    await usuario.type(
      screen.getByRole('textbox', { name: 'Motivo de la urgencia' }),
      'Respiración difícil',
    );
    await usuario.click(screen.getByRole('button', { name: 'Registrar urgencia' }));
    expect(await screen.findByText('Luna quedó en sala.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.path === '/api/citas/urgencias')).toMatchObject({
      headers: { 'X-Sede-Id': 's-1' },
      body: { mascotaId: 'luna', motivo: 'Respiración difícil' },
    });
    expect(llamadas.some((l) => l.path === '/api/disponibilidad')).toBe(false);
    if (rol === 'VETERINARIO')
      expect(llamadas.some((l) => l.path === '/api/pacientes/servicios')).toBe(false);
  },
);

it('Presenta el rechazo al registrar una urgencia y conserva el motivo para reintentar', async () => {
  const mensaje = 'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.';
  const { usuario } = preparar(
    { 'POST /api/citas/urgencias': error(424, 'PACIENTES_NO_DISPONIBLE', mensaje) },
    ['VETERINARIO'],
  );
  await buscar(usuario);
  const motivo = screen.getByRole('textbox', { name: 'Motivo de la urgencia' });
  await usuario.type(motivo, 'Herida');
  await usuario.click(screen.getByRole('button', { name: 'Registrar urgencia' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
  expect(motivo).toHaveValue('Herida');
});

it('Un cajero no tiene acceso a la pantalla ni consulta datos de citas', async () => {
  const { llamadas } = preparar({}, ['CAJERO']);
  expect(await screen.findByText('Sin pantallas de Agenda para su rol.')).toBeInTheDocument();
  expect(
    llamadas.some((l) => l.path === '/api/pacientes/servicios' || l.path === '/api/veterinarios'),
  ).toBe(false);
});
