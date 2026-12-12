// Feature M2-013
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TableroHospitalizacion } from '../../api/hospitalizacion';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import { RUTA_INGRESO_HOSPITALIZACION, RUTA_TABLERO_HOSPITALIZACION } from '../../lib/roles';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
import { ConsultarTableroDeHospitalizacionPage } from './ConsultarTableroDeHospitalizacionPage';

const rutaTablero = 'GET /api/hospitalizacion/tablero';
const rutaHistorial = 'GET /api/hospitalizaciones';
const urlEvolucion = 'https://pacientes.example.com/atenciones?mascotaId=m-1&hospitalizacionId=h-1';
const ocupante = {
  hospitalizacionId: 'h-1',
  mascota: { mascotaId: 'm-1', nombre: 'Luna', especieNombre: 'Canino' },
  alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
  tutorNombre: 'Andrea',
  ingresoEn: '2026-11-29T23:50:00-05:00',
  noches: 2,
  infeccioso: true,
  veterinario: { veterinarioId: 'u-1', nombre: 'Dra. Ana' },
  requiereAlta: true,
  motivoRequiereAlta: 'FALLECIMIENTO',
  urlEvolucion,
} as const;

const tablero: TableroHospitalizacion = {
  areas: [
    {
      area: 'GENERAL',
      jaulas: [{ jaulaId: 'g-1', codigo: 'G-01', estado: 'ACTIVA', ocupante: null }],
    },
    {
      area: 'AISLAMIENTO',
      jaulas: [
        {
          jaulaId: 'a-1',
          codigo: 'A-01',
          estado: 'ACTIVA',
          ocupante: { ...ocupante, alertas: [...ocupante.alertas] },
        },
        { jaulaId: 'a-2', codigo: 'A-02', estado: 'FUERA_DE_SERVICIO', ocupante: null },
      ],
    },
  ],
};
const rutaDetalle = 'GET /api/hospitalizaciones/h-1';
const detalle = {
  ...ocupante,
  motivo: 'Observación posoperatoria',
  tramos: [
    {
      tramoId: 't-1',
      jaulaCodigo: 'G-01',
      area: 'GENERAL',
      categoriaImpuesto: 'EXENTO',
      tarifaNoche: '85000.00',
      desde: ocupante.ingresoEn,
      hasta: '2026-11-30T10:00:00-05:00',
    },
    {
      tramoId: 't-2',
      jaulaCodigo: 'A-01',
      area: 'AISLAMIENTO',
      categoriaImpuesto: 'GENERAL',
      tarifaNoche: '96000.00',
      desde: '2026-11-30T10:00:00-05:00',
      hasta: null,
    },
  ],
};
const resultados = {
  total: 2,
  tamanoPagina: 1,
  items: [
    {
      hospitalizacionId: 'h-2',
      mascota: { ...ocupante.mascota, nombre: 'Sol' },
      ingresoEn: ocupante.ingresoEn,
      altaEn: '2026-12-01T10:00:00-05:00',
      estado: 'CERRADA',
      motivoAlta: 'MEJORIA',
      noches: 2,
      jaula: { codigo: 'G-01', area: 'GENERAL' },
    },
  ],
};

beforeEach(() => {
  sessionStorage.clear();
  guardarSedeActiva('s-1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function abrir(rutas: Record<string, Ruta> = {}, esVeterinario = true, puedeVerHistorial = false) {
  const llamadas = instalarFetch({
    [rutaTablero]: { status: 200, body: tablero },
    [rutaDetalle]: { status: 200, body: detalle },
    ...rutas,
  });
  render(
    <ConsultarTableroDeHospitalizacionPage
      zona="America/Bogota"
      esVeterinario={esVeterinario}
      puedeVerHistorial={puedeVerHistorial}
    />,
  );
  return llamadas;
}

it('Ocupación y Requiere alta: agrupa las jaulas y destaca el fallecimiento con texto', async () => {
  abrir();
  expect(screen.getByRole('status')).toHaveTextContent('Cargando tablero');
  const ocupada = within(
    (await screen.findByRole('heading', { name: 'A-01' })).closest('article')!,
  );
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((elemento) => elemento.textContent),
  ).toEqual(['General', 'Aislamiento']);
  expect(ocupada.getByText('Luna · Canino')).toBeVisible();
  expect(ocupada.getByText('Andrea')).toBeVisible();
  expect(ocupada.getByText('Penicilina')).toBeVisible();
  expect(ocupada.getByText('Dra. Ana')).toBeVisible();
  expect(ocupada.getByText('2')).toBeVisible();
  expect(ocupada.getByText('Sí')).toBeVisible();
  expect(ocupada.getByText('Requiere alta')).toBeVisible();
  expect(ocupada.getByText(/Fallecimiento/)).toBeVisible();
  expect(screen.getByText('Fuera de servicio')).toBeVisible();
  expect(screen.getAllByText('Sin ocupante')).toHaveLength(2);
});

it('Evolución: el veterinario recibe el enlace exacto de M1', async () => {
  abrir();
  expect(await screen.findByRole('link', { name: 'Registrar evolución' })).toHaveAttribute(
    'href',
    urlEvolucion,
  );
});

it('Recepción puede abrir el detalle con tramos y no ve evolución ni historial', async () => {
  const llamadas = abrir({}, false);
  fireEvent.click(await screen.findByRole('button', { name: 'Ver estancia de Luna en A-01' }));
  const dialogo = within(await screen.findByRole('dialog', { name: 'Estancia de Luna' }));
  const lista = await dialogo.findByRole('table', { name: 'Tramos de hospitalización' });
  const [, cerrado, abierto] = within(lista).getAllByRole('row');
  expect(cerrado).toHaveTextContent('G-01');
  expect(cerrado).toHaveTextContent('85000.00 COP');
  expect(abierto).toHaveTextContent('A-01');
  expect(abierto).toHaveTextContent('En curso');
  expect(llamadas.some(({ path }) => path === '/api/hospitalizaciones/h-1')).toBe(true);
  expect(screen.queryByRole('link', { name: 'Registrar evolución' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Historial de estancias' })).not.toBeInTheDocument();
  expect(llamadas.some(({ path }) => path === '/api/hospitalizaciones')).toBe(false);
});

it('Historial: aplica los filtros locales y conserva los filtros al paginar', async () => {
  const llamadas = abrir(
    {
      [rutaHistorial]: ({ query }) => ({
        status: 200,
        body: {
          ...resultados,
          pagina: Number(query.get('pagina')),
          items: resultados.items.map((fila) => ({
            ...fila,
            mascota: { ...fila.mascota, nombre: query.get('pagina') === '2' ? 'Nube' : 'Sol' },
          })),
        },
      }),
    },
    false,
    true,
  );
  const seccion = within(screen.getByRole('region', { name: 'Historial de estancias' }));
  expect(await seccion.findByText('Sol · Canino')).toBeVisible();
  expect(seccion.getByText('Mejoría')).toBeVisible();
  fireEvent.change(seccion.getByLabelText('Estado'), { target: { value: 'CERRADA' } });
  fireEvent.change(seccion.getByLabelText('Desde'), { target: { value: '2026-11-01' } });
  fireEvent.change(seccion.getByLabelText('Hasta'), { target: { value: '2026-11-30' } });
  fireEvent.click(seccion.getByRole('button', { name: 'Consultar historial' }));
  fireEvent.click(await seccion.findByRole('button', { name: 'Siguiente' }));
  expect(await seccion.findByText('Nube · Canino')).toBeVisible();
  const peticiones = llamadas.filter(({ path }) => path === '/api/hospitalizaciones');
  expect(
    peticiones.slice(-2).map(({ query, headers }) => ({
      consulta: Object.fromEntries(query),
      sede: headers['X-Sede-Id'],
    })),
  ).toEqual([
    {
      consulta: { pagina: '1', estado: 'CERRADA', desde: '2026-11-01', hasta: '2026-11-30' },
      sede: 's-1',
    },
    {
      consulta: { pagina: '2', estado: 'CERRADA', desde: '2026-11-01', hasta: '2026-11-30' },
      sede: 's-1',
    },
  ]);
  expect(screen.queryByRole('link', { name: 'Registrar evolución' })).not.toBeInTheDocument();
});

it('Refresca el tablero a los 60 segundos sin sustituir la vista por el estado de carga', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  abrir();
  const cargada = await screen.findByText('Luna · Canino');
  const fetchSimulado = vi.mocked(fetch);
  let responderRefresco!: (respuesta: Response) => void;
  const respuestaPendiente = new Promise<Response>((resolver) => {
    responderRefresco = resolver;
  });
  fetchSimulado.mockReturnValueOnce(respuestaPendiente);

  await act(async () => vi.advanceTimersByTime(59_999));
  expect(fetchSimulado).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTime(1));
  expect(fetchSimulado).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Luna · Canino')).toBe(cargada);
  expect(cargada).toBeVisible();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();

  const actualizado: TableroHospitalizacion = {
    areas: [
      {
        area: 'GENERAL',
        jaulas: [{ jaulaId: 'g-2', codigo: 'G-02', estado: 'ACTIVA', ocupante: null }],
      },
    ],
  };
  await act(async () => {
    responderRefresco(new Response(JSON.stringify(actualizado), { status: 200 }));
  });
  expect(screen.getByRole('heading', { name: 'G-02' })).toBeVisible();
  expect(cargada).not.toBeInTheDocument();
});

it('Al cambiar de sede vuelve a consultar tablero e historial con la sede nueva', async () => {
  const llamadas = abrir(
    {
      [rutaTablero]: ({ headers }) => ({
        status: 200,
        body: headers['X-Sede-Id'] === 's-1' ? tablero : { areas: [] },
      }),
      [rutaHistorial]: ({ headers }) => ({
        status: 200,
        body:
          headers['X-Sede-Id'] === 's-1'
            ? { ...resultados, pagina: 1 }
            : { pagina: 1, tamanoPagina: 20, total: 0, items: [] },
      }),
    },
    true,
    true,
  );
  expect(await screen.findByText('Luna · Canino')).toBeVisible();
  expect(await screen.findByText('Sol · Canino')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Ver estancia de Luna en A-01' }));
  expect(await screen.findByRole('table', { name: 'Tramos de hospitalización' })).toBeVisible();
  act(() => guardarSedeActiva('s-2'));
  expect(screen.queryByText('Luna · Canino')).not.toBeInTheDocument();
  expect(screen.queryByText('Sol · Canino')).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Estancia de Luna' })).not.toBeInTheDocument();
  expect(screen.getByText('Cargando tablero…')).toBeVisible();
  expect(screen.getByText('Cargando historial…')).toBeVisible();
  expect(await screen.findByText('No hay jaulas para mostrar en esta sede.')).toBeVisible();
  expect(await screen.findByText('No hay estancias para esta consulta.')).toBeVisible();
  for (const ruta of [rutaTablero, rutaHistorial]) {
    expect(
      llamadas
        .filter(({ method, path }) => method + ' ' + path === ruta)
        .map(({ headers }) => headers['X-Sede-Id']),
    ).toEqual(['s-1', 's-2']);
  }
});

it('Presenta el mensaje de ErrorApi y permite reintentar', async () => {
  const consultar = vi
    .fn()
    .mockReturnValueOnce(error(422, 'ERROR_INESPERADO', 'Vuelva a consultar el tablero.'))
    .mockReturnValue({ status: 200, body: { areas: [] } });
  abrir({ [rutaTablero]: consultar });
  expect(await screen.findByText('Vuelva a consultar el tablero.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay jaulas para mostrar en esta sede.')).toBeVisible();
});

it.each([
  ['VETERINARIO', true],
  ['RECEPCIONISTA', true],
  ['ADMIN_CLINICA', true],
  ['CAJERO', false],
] as const)('Menú y acceso al tablero para %s', async (rol, permitido) => {
  instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombre: 'Clínica' } },
    'GET /api/sedes': {
      status: 200,
      body: { items: [{ sedeId: 's-1', nombre: 'Sede principal' }] },
    },
    [rutaTablero]: { status: 200, body: { areas: [] } },
    [rutaHistorial]: { status: 200, body: { pagina: 1, tamanoPagina: 20, total: 0, items: [] } },
  });
  renderizarApp(RUTA_TABLERO_HOSPITALIZACION, sesionDePrueba({ roles: [rol] }));
  const menu = within(await screen.findByRole('navigation', { name: 'Secciones' }));
  const enlace = menu.queryByRole('link', { name: 'Tablero de hospitalización' });
  if (permitido) {
    expect(enlace).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: 'Tablero de hospitalización' })).toBeVisible();
  } else {
    expect(enlace).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Tablero de hospitalización' }),
    ).not.toBeInTheDocument();
  }
});

it('El enlace del tablero es exacto y no se activa en el ingreso', async () => {
  instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombre: 'Clínica' } },
    'GET /api/sedes': {
      status: 200,
      body: { items: [{ sedeId: 's-1', nombre: 'Sede principal' }] },
    },
  });
  renderizarApp(RUTA_INGRESO_HOSPITALIZACION, sesionDePrueba({ roles: ['VETERINARIO'] }));
  const menu = within(await screen.findByRole('navigation', { name: 'Secciones' }));
  expect(menu.getByRole('link', { name: 'Ingreso a hospitalización' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(menu.getByRole('link', { name: 'Tablero de hospitalización' })).not.toHaveAttribute(
    'aria-current',
  );
});
