// Feature M2-006
// Feature M2-008
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AgendaConsultada, CitaAgenda, DetalleCita } from '../../api/agenda';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const ana = { veterinarioId: 'vet-a', nombre: 'Dra. Gómez', activo: true };
const bruno = { veterinarioId: 'vet-b', nombre: 'Dr. Ruiz', activo: false };
const clara = { veterinarioId: 'vet-c', nombre: 'Dra. Gil', activo: true };
const hogar = '2026-12-21';
const luna: CitaAgenda = {
  citaId: 'c-1',
  tipo: 'PROGRAMADA',
  estado: 'PROGRAMADA',
  inicio: '2026-12-21T20:00:00-05:00',
  fin: '2026-12-21T20:30:00-05:00',
  mascota: { mascotaId: 'm-1', nombre: 'Luna' },
  tutorNombre: 'Ana Pérez',
  servicio: { servicioId: 's-1', nombre: 'Consulta general' },
  veterinario: ana,
  version: 1,
};
const rio: CitaAgenda = {
  ...luna,
  citaId: 'c-2',
  estado: 'ATENDIDA',
  inicio: '2026-12-21T10:00:00-05:00',
  fin: '2026-12-21T10:30:00-05:00',
  mascota: { mascotaId: 'm-2', nombre: 'Río' },
  veterinario: bruno,
};
const coco: CitaAgenda = {
  ...luna,
  citaId: 'c-3',
  inicio: '2026-12-21T12:00:00-05:00',
  fin: '2026-12-21T12:30:00-05:00',
  mascota: { mascotaId: 'm-3', nombre: 'Coco' },
  veterinario: clara,
  estado: 'CANCELADA',
};
const nora: CitaAgenda = {
  ...luna,
  citaId: 'c-4',
  inicio: '2026-12-21T08:00:00-05:00',
  fin: '2026-12-21T08:00:00-05:00',
  mascota: { mascotaId: 'm-4', nombre: 'Nora' },
  veterinario: null,
  servicio: null,
  tipo: 'URGENCIA',
  estado: 'EN_SALA',
};
const agenda: AgendaConsultada = {
  items: [nora, rio, coco, luna],
  veterinarios: [ana],
  franjas: [
    { veterinarioId: ana.veterinarioId, diaSemana: 1, horaInicio: '08:00', horaFin: '18:00' },
  ],
  bloqueos: [
    {
      bloqueoId: 'b-1',
      veterinarioId: ana.veterinarioId,
      inicio: '2026-12-21T13:00:00-05:00',
      fin: '2026-12-21T14:00:00-05:00',
      motivo: 'PERMISO',
    },
  ],
};
const detalle: DetalleCita = {
  ...luna,
  mascota: {
    ...luna.mascota,
    especie: 'Canino',
    alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
  },
  tutor: { tutorId: 't-1', nombre: 'Ana Pérez', email: 'ana@example.test', telefono: '3001234567' },
  motivo: 'Control',
  notas: 'Traer resultados',
  llegadaEn: null,
  version: 1,
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-22T01:15:00Z'));
});

afterEach(() => vi.useRealTimers());

function preparar(
  roles = ['RECEPCIONISTA'],
  rutas: Record<string, Ruta> = {},
  ruta = '/agenda',
  zonaHoraria = 'America/Bogota',
) {
  const llamadas = instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
    'GET /api/sedes': {
      status: 200,
      body: {
        items: [
          { sedeId: 's-1', nombre: 'Centro', activa: true },
          { sedeId: 's-2', nombre: 'Norte', activa: true },
        ],
      },
    },
    'GET /api/veterinarios': { status: 200, body: { items: [ana, clara] } },
    'GET /api/citas': ({ query }) => {
      const vet = query.get('veterinarioId');
      const estado = query.get('estado');
      return {
        status: 200,
        body: {
          items: agenda.items.filter(
            (cita) =>
              (!vet || cita.veterinario?.veterinarioId === vet) &&
              (!estado || cita.estado === estado),
          ),
          veterinarios: agenda.veterinarios.filter(
            (vetAgenda) => !vet || vetAgenda.veterinarioId === vet,
          ),
          franjas: agenda.franjas.filter((franja) => !vet || franja.veterinarioId === vet),
          bloqueos: agenda.bloqueos.filter((bloqueo) => !vet || bloqueo.veterinarioId === vet),
        },
      };
    },
    'GET /api/citas/c-1': { status: 200, body: detalle },
    ...rutas,
  });
  renderizarApp(
    ruta,
    sesionDePrueba({
      roles,
      usuarioId: ana.veterinarioId,
      nombre: ana.nombre,
      sedes: ['s-1', 's-2'],
      zonaHoraria,
    }),
  );
  return { llamadas, usuario: userEvent.setup() };
}

it('Agenda del día: muestra tres columnas con sus citas y estados, un inactivo y la columna Sin veterinario', async () => {
  const { llamadas } = preparar();
  const dia = await screen.findByRole('region', { name: '21 dic 2026' });
  expect(within(dia).getByRole('group', { name: ana.nombre })).toHaveTextContent('Programada');
  expect(within(dia).getByRole('group', { name: bruno.nombre })).toHaveTextContent('Atendida');
  expect(within(dia).getByRole('group', { name: clara.nombre })).toHaveTextContent('Cancelada');
  expect(within(dia).getByRole('group', { name: 'Sin veterinario' })).toHaveTextContent(
    'Urgencia · En sala',
  );
  expect(screen.getByText('Inactivo')).toBeInTheDocument();
  expect(within(dia).getByText('Permiso')).toBeInTheDocument();
  expect(screen.getByLabelText('Fecha')).toHaveValue(hogar);
  expect(llamadas.find(({ path }) => path === '/api/citas')?.headers['X-Sede-Id']).toBe('s-1');
  expect(
    within(screen.getByRole('main')).getByRole('link', { name: 'Agendar cita' }),
  ).toHaveAttribute('href', '/agenda/nueva');
  expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page');
});

it('Muestra Inactivo en la columna de un veterinario con franja y sin citas', async () => {
  preparar(undefined, {
    'GET /api/citas': {
      status: 200,
      body: {
        items: [],
        veterinarios: [bruno],
        franjas: [{ ...agenda.franjas[0], veterinarioId: bruno.veterinarioId }],
        bloqueos: [],
      } satisfies AgendaConsultada,
    },
  });
  const calendario = await screen.findByRole('region', { name: 'Calendario de citas' });
  expect(within(calendario).getByRole('heading', { name: bruno.nombre })).toBeInTheDocument();
  expect(within(calendario).getByText('Inactivo')).toBeInTheDocument();
  expect(screen.getByText('No hay citas para este rango y filtros.')).toBeInTheDocument();
});

it('Vista semana y día: de lunes a domingo para la fecha elegida', async () => {
  const { usuario, llamadas } = preparar();
  await screen.findByRole('region', { name: '21 dic 2026' });
  const fecha = screen.getByLabelText('Fecha');
  fireEvent.change(fecha, { target: { value: '2026-12-23' } });
  await screen.findByRole('region', { name: '23 dic 2026' });
  await usuario.selectOptions(screen.getByLabelText('Vista'), 'semana');
  await screen.findByRole('region', { name: '27 dic 2026' });
  expect(screen.getByRole('region', { name: '21 dic 2026' })).toBeInTheDocument();
  expect(screen.getAllByRole('region', { name: /dic 2026/ })).toHaveLength(7);
  expect(
    llamadas
      .filter(({ path }) => path === '/api/citas')
      .at(-1)
      ?.query.toString(),
  ).toBe('desde=2026-12-21&hasta=2026-12-27');
  await usuario.selectOptions(screen.getByLabelText('Vista'), 'dia');
  await screen.findByRole('region', { name: '23 dic 2026' });
  expect(screen.getAllByRole('region', { name: /dic 2026/ })).toHaveLength(1);
});

it('Agenda propia: abre filtrada por el usuario veterinario y permite cambiar a Todos y a otro veterinario', async () => {
  const { usuario, llamadas } = preparar(['VETERINARIO']);
  await screen.findByRole('button', { name: 'Luna, 20:00, Programada' });
  const filtro = screen.getByLabelText('Veterinario');
  expect(filtro).toHaveValue(ana.veterinarioId);
  expect(llamadas.find(({ path }) => path === '/api/citas')?.query.get('veterinarioId')).toBe(
    ana.veterinarioId,
  );
  expect(screen.queryByRole('button', { name: /Coco/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Agendar cita' })).not.toBeInTheDocument();
  await usuario.selectOptions(filtro, '');
  expect(await screen.findByRole('button', { name: /Coco/ })).toBeInTheDocument();
  expect(
    llamadas
      .filter(({ path }) => path === '/api/citas')
      .at(-1)
      ?.query.has('veterinarioId'),
  ).toBe(false);
  await usuario.selectOptions(filtro, clara.veterinarioId);
  await screen.findByRole('button', { name: /Coco/ });
  expect(screen.queryByRole('button', { name: /Luna/ })).not.toBeInTheDocument();
});

it('Con rol de recepción y veterinario, abre en Todos y filtra por estado', async () => {
  const { usuario, llamadas } = preparar(['RECEPCIONISTA', 'VETERINARIO']);
  await screen.findByRole('button', { name: /Luna/ });
  expect(screen.getByLabelText('Veterinario')).toHaveValue('');
  await usuario.selectOptions(screen.getByLabelText('Estado'), 'CANCELADA');
  await screen.findByRole('button', { name: /Coco/ });
  expect(screen.queryByRole('button', { name: /Luna/ })).not.toBeInTheDocument();
  expect(
    llamadas
      .filter(({ path }) => path === '/api/citas')
      .at(-1)
      ?.query.get('estado'),
  ).toBe('CANCELADA');
});

it('Detalle: abre la cita al hacer clic, formatea horas en la zona de la clínica y cierra el diálogo', async () => {
  const { usuario, llamadas } = preparar(['ADMIN_CLINICA']);
  await usuario.click(await screen.findByRole('button', { name: 'Luna, 20:00, Programada' }));
  const dialogo = screen.getByRole('dialog', { name: 'Detalle de la cita' });
  await within(dialogo).findByText('Luna · Canino');
  for (const valor of [
    'Penicilina',
    'Ana Pérez',
    'ana@example.test',
    '3001234567',
    'Consulta general',
    'Dra. Gómez',
    '21 dic 2026 · 20:00',
    '21 dic 2026 · 20:30',
    'Control',
    'Traer resultados',
  ]) {
    expect(within(dialogo).getByText(valor)).toBeInTheDocument();
  }
  expect(
    llamadas.find(({ path }) => path === '/api/citas/c-1')?.headers['X-Sede-Id'],
  ).toBeUndefined();
  await usuario.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Luna, 20:00, Programada' })).toHaveFocus();
});

it('Usa el día y las horas de Tokio aunque en UTC todavía sea el día anterior', async () => {
  vi.setSystemTime(new Date('2026-12-21T16:15:00Z'));
  const horario = { inicio: '2026-12-22T01:30:00+09:00', fin: '2026-12-22T02:00:00+09:00' };
  const { usuario, llamadas } = preparar(
    undefined,
    {
      'GET /api/citas': {
        status: 200,
        body: { ...agenda, items: [{ ...luna, ...horario }], franjas: [], bloqueos: [] },
      },
      'GET /api/citas/c-1': { status: 200, body: { ...detalle, ...horario } },
    },
    '/agenda',
    'Asia/Tokyo',
  );
  const dia = await screen.findByRole('region', { name: '22 dic 2026' });
  expect(llamadas.find(({ path }) => path === '/api/citas')?.query.get('desde')).toBe('2026-12-22');
  await usuario.click(within(dia).getByRole('button', { name: 'Luna, 01:30, Programada' }));
  const dialogo = screen.getByRole('dialog', { name: 'Detalle de la cita' });
  expect(await within(dialogo).findByText('22 dic 2026 · 01:30')).toBeInTheDocument();
  expect(within(dialogo).getByText('22 dic 2026 · 02:00')).toBeInTheDocument();
});

it('Muestra carga, vacío y los mensajes de ErrorApi con opción de reintentar', async () => {
  let resolver!: () => void;
  const pausa = new Promise<void>((resolve) => {
    resolver = resolve;
  });
  let intento = 0;
  const { usuario } = preparar(undefined, {
    'GET /api/citas': () => {
      intento++;
      return intento === 1
        ? error(403, 'SEDE_NO_PERMITIDA', 'No tiene acceso a la sede seleccionada.')
        : { status: 200, body: { items: [], veterinarios: [], franjas: [], bloqueos: [] } };
    },
  });
  const fetchFalso = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    if (String(input).startsWith('/api/citas?')) await pausa;
    return fetchFalso(input, init);
  });
  try {
    expect(await screen.findByText('Cargando agenda…')).toBeInTheDocument();
  } finally {
    resolver();
  }
  expect(await screen.findByText('No tiene acceso a la sede seleccionada.')).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay citas para este rango y filtros.')).toBeInTheDocument();
});

it('Si cambia la sede, recarga con la cabecera nueva y descarta el detalle anterior', async () => {
  const { usuario, llamadas } = preparar();
  await usuario.click(await screen.findByRole('button', { name: /Luna/ }));
  await screen.findByText('Penicilina');
  await usuario.selectOptions(screen.getByLabelText('Sede activa'), 's-2');
  await waitFor(() =>
    expect(llamadas.filter(({ path }) => path === '/api/citas').at(-1)?.headers['X-Sede-Id']).toBe(
      's-2',
    ),
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('CAJERO no accede a /agenda ni la ve en el menú', async () => {
  const { llamadas } = preparar(['CAJERO']);
  expect(await screen.findByText('Sin pantallas de Agenda para su rol.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Agenda' })).not.toBeInTheDocument();
  expect(llamadas.some(({ path }) => path === '/api/citas')).toBe(false);
});

it('Mantiene un solo enlace activo del menú al abrir /agenda/nueva', async () => {
  preparar(undefined, {}, '/agenda/nueva');
  const menu = screen.getByRole('navigation', { name: 'Secciones' });
  expect(within(menu).getByRole('link', { name: 'Agendar cita' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(within(menu).getByRole('link', { name: 'Agenda' })).not.toHaveAttribute('aria-current');
});
