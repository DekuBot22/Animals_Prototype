// Feature M2-009
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CitaAgenda } from '../../api/agenda';
import type { CitaSalaEspera } from '../../api/sala-espera';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import { navegador } from '../../lib/sso';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
import { ConsultarSalaDeEsperaPage } from './ConsultarSalaDeEsperaPage';
import { RegistrarLlegadaDelPacientePage } from './RegistrarLlegadaDelPacientePage';

const llegadaEn = '2026-12-21T10:05:00-05:00';
const zona = 'America/Bogota';
const veterinario = { veterinarioId: 'u-1', nombre: 'Dra. Ana' };
const cita: CitaSalaEspera = {
  citaId: 'cita-1',
  tipo: 'PROGRAMADA',
  estado: 'EN_SALA',
  version: 2,
  mascota: { mascotaId: 'm-1', nombre: 'Luna', especie: 'Canino' },
  alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
  tutorNombre: 'Andrea',
  servicio: { servicioId: 's-0', nombre: 'Consulta general' },
  veterinarioAsignado: { veterinarioId: 'u-2', nombre: 'Dr. Ruiz' },
  atiende: null,
  llegadaEn,
  minutosEspera: 15,
};
const atendida: CitaSalaEspera = {
  ...cita,
  estado: 'EN_ATENCION',
  atiende: veterinario,
  version: 3,
};
const lista = (...items: CitaSalaEspera[]) => ({ status: 200, body: { items } });
const ruta = 'GET /api/sala-espera';
const citasDelDia = (item: CitaAgenda) => ({
  status: 200,
  body: { items: [item], veterinarios: [], franjas: [], bloqueos: [] },
});

beforeEach(() => {
  sessionStorage.clear();
  guardarSedeActiva('s-1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function abrir(rutas: Record<string, Ruta> = {}, zonaClinica = zona) {
  const llamadas = instalarFetch({ [ruta]: lista(cita), ...rutas });
  render(
    <ConsultarSalaDeEsperaPage zona={zonaClinica} veterinarioId={veterinario.veterinarioId} />,
  );
  return llamadas;
}

it('Conserva el orden, con urgencia, alertas, minutos de espera y quién atiende', async () => {
  const urgente: CitaSalaEspera = {
    ...atendida,
    citaId: 'cita-2',
    tipo: 'URGENCIA',
    mascota: { ...cita.mascota, nombre: 'Sol' },
    minutosEspera: 3,
  };
  abrir({ [ruta]: lista(urgente, cita) });
  const tabla = await screen.findByRole('table');
  const [, primera, segunda] = within(tabla).getAllByRole('row');
  expect(primera).toHaveTextContent('Sol');
  expect(primera).toHaveTextContent('Urgencia');
  expect(primera).toHaveTextContent('3 min');
  expect(primera).toHaveTextContent('Dra. Ana');
  expect(primera).toHaveTextContent('En atención');
  expect(segunda).toHaveTextContent('Luna');
  expect(segunda).toHaveTextContent('Penicilina');
  expect(segunda).toHaveTextContent('15 min');
  expect(segunda).toHaveTextContent('Dr. Ruiz');
  expect(segunda).toHaveTextContent('En sala');
});

it('SC-001 de M2-008: muestra a los 25 segundos una llegada registrada justo después de cargar', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(llegadaEn));
  const programada: CitaAgenda = {
    ...cita,
    estado: 'PROGRAMADA',
    version: 1,
    inicio: llegadaEn,
    fin: '2026-12-21T10:20:00-05:00',
    llegadaEn: null,
    veterinario: null,
  };
  let registroEn: number | null = null;
  const consultar = vi.fn(() => (registroEn === null ? lista() : lista(cita)));
  const llamadas = abrir({
    [ruta]: consultar,
    'GET /api/citas': () =>
      citasDelDia(
        registroEn === null
          ? programada
          : { ...programada, estado: 'EN_SALA', llegadaEn, version: 2 },
      ),
    'PATCH /api/citas/cita-1/llegada': () => {
      registroEn = Date.now();
      return { status: 200, body: { estado: 'EN_SALA', llegadaEn, version: 2 } };
    },
  });
  render(<RegistrarLlegadaDelPacientePage zona={zona} />);

  expect(
    await screen.findByText('No hay pacientes en la sala de espera de esta sede.'),
  ).toBeInTheDocument();
  const cargaEn = Date.now();
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar llegada de Luna, 10:05' }));
  expect(await screen.findByText('Llegada registrada.')).toBeInTheDocument();
  expect(registroEn).toBe(cargaEn);
  expect(llamadas.find((l) => l.method === 'PATCH')).toMatchObject({ body: { version: 1 } });
  await act(() => vi.advanceTimersByTimeAsync(24_999));
  expect(consultar).toHaveBeenCalledTimes(1);
  expect(
    screen.queryByRole('table', { name: 'Pacientes en sala de espera' }),
  ).not.toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(consultar).toHaveBeenCalledTimes(2);
  expect(
    within(screen.getByRole('table', { name: 'Pacientes en sala de espera' })).getByText('Luna'),
  ).toBeInTheDocument();
  expect(Date.now() - cargaEn).toBeLessThan(30_000);
});

it('Al desmontar limpia el intervalo y deja de consultar la sala', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const temporizadoresIniciales = vi.getTimerCount();
  const llamadas = instalarFetch({ [ruta]: lista(cita) });
  const { unmount } = render(<ConsultarSalaDeEsperaPage zona={zona} />);
  await screen.findByRole('table');
  expect(vi.getTimerCount()).toBe(temporizadoresIniciales + 1);

  unmount();
  expect(vi.getTimerCount()).toBe(temporizadoresIniciales);
  await act(() => vi.advanceTimersByTimeAsync(25_000));

  expect(llamadas).toHaveLength(1);
});

it.each([
  ['automática de 25 segundos', false],
  ['después de devolver una cita', true],
] as const)('Conserva la tabla durante la recarga %s', async (_descripcion, devolver) => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  abrir({
    [ruta]: lista(devolver ? atendida : cita),
    'PATCH /api/citas/cita-1/devolver-a-sala': {
      status: 200,
      body: { estado: 'EN_SALA', version: 4 },
    },
  });
  const tabla = await screen.findByRole('table');
  const fetchSimulado = vi.mocked(fetch);
  if (devolver) fetchSimulado.mockImplementationOnce(fetchSimulado.getMockImplementation()!);
  let responderRecarga!: (respuesta: Response) => void;
  const pendiente = new Promise<Response>((resolver) => {
    responderRecarga = resolver;
  });
  fetchSimulado.mockReturnValueOnce(pendiente);

  if (devolver) {
    await act(async () => {
      fireEvent.click(
        within(tabla).getByRole('button', { name: 'Devolver a la sala a Luna, llegó 10:05' }),
      );
    });
  } else {
    await act(() => vi.advanceTimersByTimeAsync(25_000));
  }

  expect(fetchSimulado).toHaveBeenCalledTimes(devolver ? 3 : 2);
  expect(screen.getByRole('table')).toBe(tabla);
  expect(within(tabla).getByText('Luna')).toBeInTheDocument();
  expect(within(tabla).getByRole('button')).toBeDisabled();

  await act(async () => {
    const { body, status } = lista({ ...cita, version: 4, minutosEspera: 16 });
    responderRecarga(new Response(JSON.stringify(body), { status }));
  });
  expect(within(tabla).getByText('16 min')).toBeInTheDocument();
  expect(within(tabla).getByRole('button', { name: 'Atender a Luna, llegó 10:05' })).toBeEnabled();
});

it('Al cambiar de sede pide la lista nueva y muestra solo sus pacientes', async () => {
  const sol = { ...cita, mascota: { ...cita.mascota, nombre: 'Sol' } };
  const llamadas = abrir({
    [ruta]: ({ headers }) => (headers['X-Sede-Id'] === 's-1' ? lista(cita) : lista(sol)),
  });
  expect(await screen.findByText('Luna')).toBeInTheDocument();
  act(() => guardarSedeActiva('s-2'));
  expect(await screen.findByText('Sol')).toBeInTheDocument();
  expect(screen.queryByText('Luna')).not.toBeInTheDocument();
  expect(llamadas.map(({ headers }) => headers['X-Sede-Id'])).toEqual(['s-1', 's-2']);
});

it('Atender envía la versión y navega a urlAtencion en la misma pestaña', async () => {
  const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
  const urlAtencion = 'https://pacientes.test/atenciones?mascotaId=m-1&citaId=cita-1';
  const llamadas = abrir({
    'PATCH /api/citas/cita-1/atender': {
      status: 200,
      body: { estado: 'EN_ATENCION', version: 3, urlAtencion },
    },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Atender a Luna, llegó 10:05' }));
  await act(async () => undefined);
  expect(ir).toHaveBeenCalledTimes(1);
  expect(ir).toHaveBeenCalledWith(urlAtencion);
  expect(llamadas[1]).toMatchObject({
    method: 'PATCH',
    body: { version: 2 },
    headers: { 'X-Sede-Id': 's-1' },
  });
});

it('Devolver usa la versión de la atención y recarga la cita en sala', async () => {
  const llamadas = abrir({
    [ruta]: vi
      .fn()
      .mockReturnValueOnce(lista(atendida))
      .mockReturnValue(lista({ ...cita, version: 4 })),
    'PATCH /api/citas/cita-1/devolver-a-sala': {
      status: 200,
      body: { estado: 'EN_SALA', version: 4 },
    },
  });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Devolver a la sala a Luna, llegó 10:05' }),
  );
  expect(await screen.findByText('Cita devuelta a la sala.')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Atender a Luna, llegó 10:05' })).toBeEnabled();
  expect(llamadas[1]).toMatchObject({ method: 'PATCH', body: { version: 3 } });
});

it.each([
  ['TRANSICION_NO_PERMITIDA', 'El estado actual de la cita no permite esta acción.', 409],
  ['VERSION_EN_CONFLICTO', 'Otra persona modificó la cita.', 409],
  ['NO_ES_QUIEN_ATIENDE', 'Solo el veterinario que tomó la cita puede devolverla a la sala.', 403],
] as const)('Muestra el mensaje de %s y recarga la lista', async (codigo, mensaje, status) => {
  const devolver = codigo === 'NO_ES_QUIEN_ATIENDE';
  const otraAtencion = { ...atendida, atiende: cita.veterinarioAsignado };
  const responder = vi
    .fn()
    .mockReturnValueOnce(lista(devolver ? atendida : cita))
    .mockReturnValue(lista(otraAtencion));
  abrir({
    [ruta]: responder,
    [`PATCH /api/citas/cita-1/${devolver ? 'devolver-a-sala' : 'atender'}`]: error(
      status,
      codigo,
      mensaje,
    ),
  });
  fireEvent.click(
    await screen.findByRole('button', {
      name: devolver ? 'Devolver a la sala a Luna, llegó 10:05' : 'Atender a Luna, llegó 10:05',
    }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
  expect(await screen.findByText('En atención')).toBeInTheDocument();
  expect(responder).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it.each(['VETERINARIO', 'RECEPCIONISTA', 'ADMIN_CLINICA', 'CAJERO'])(
  'Permisos de menú, ruta y acciones para %s',
  async (rol) => {
    const sol = { ...atendida, citaId: 'cita-2', mascota: { ...cita.mascota, nombre: 'Sol' } };
    const max = {
      ...atendida,
      citaId: 'cita-3',
      mascota: { ...cita.mascota, nombre: 'Max' },
      atiende: cita.veterinarioAsignado,
    };
    const llamadas = instalarFetch({
      'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
      'GET /api/sedes': {
        status: 200,
        body: { items: [{ sedeId: 's-1', nombre: 'Centro', activa: true }] },
      },
      [ruta]: lista(cita, max, sol),
    });
    renderizarApp('/sala-espera', sesionDePrueba({ roles: [rol] }));
    if (rol === 'CAJERO') {
      expect(await screen.findByText('Sin pantallas de Agenda para su rol.')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Sala de espera' })).not.toBeInTheDocument();
      expect(llamadas.some(({ path }) => path === '/api/sala-espera')).toBe(false);
      return;
    }
    expect(await screen.findByRole('link', { name: 'Sala de espera' })).toHaveAttribute(
      'href',
      '/sala-espera',
    );
    const tabla = within(await screen.findByRole('table', { name: 'Pacientes en sala de espera' }));
    if (rol === 'VETERINARIO') {
      expect(tabla.getByRole('button', { name: 'Atender a Luna, llegó 10:05' })).toBeEnabled();
      expect(
        tabla.getByRole('button', { name: 'Devolver a la sala a Sol, llegó 10:05' }),
      ).toBeEnabled();
      expect(
        tabla.queryByRole('button', { name: 'Devolver a la sala a Max, llegó 10:05' }),
      ).not.toBeInTheDocument();
    } else {
      expect(tabla.queryByRole('button')).not.toBeInTheDocument();
    }
  },
);

it('La llegada usa la zona de la clínica y puede caer el día siguiente', async () => {
  const llegadaUtc = '2026-12-21T21:05:00Z';
  abrir(
    {
      [ruta]: lista(
        { ...cita, llegadaEn: llegadaUtc },
        {
          ...atendida,
          citaId: 'cita-2',
          mascota: { ...atendida.mascota, mascotaId: 'm-2', nombre: 'Sol' },
          llegadaEn: llegadaUtc,
        },
      ),
    },
    'Pacific/Kiritimati',
  );

  const tabla = within(await screen.findByRole('table'));
  expect(tabla.getAllByText('22 dic 2026 · 11:05')).toHaveLength(2);
  expect(tabla.getByRole('button', { name: 'Atender a Luna, llegó 11:05' })).toBeEnabled();
  expect(
    tabla.getByRole('button', { name: 'Devolver a la sala a Sol, llegó 11:05' }),
  ).toBeEnabled();
});

it.each([
  ['Atender a', cita],
  ['Devolver a la sala a', atendida],
] as const)(
  '%s distingue en cada fila a dos mascotas llamadas Luna por su hora local',
  async (accion, fila) => {
    abrir({
      [ruta]: lista(fila, {
        ...fila,
        citaId: 'cita-2',
        mascota: { ...fila.mascota, mascotaId: 'm-2' },
        llegadaEn: '2026-12-21T15:12:00Z',
      }),
    });

    const tabla = await screen.findByRole('table');
    const [, primera, segunda] = within(tabla).getAllByRole('row');
    expect(screen.getByRole('button', { name: `${accion} Luna, llegó 10:05` })).toBe(
      within(primera).getByRole('button'),
    );
    expect(screen.getByRole('button', { name: `${accion} Luna, llegó 10:12` })).toBe(
      within(segunda).getByRole('button'),
    );
  },
);

it('Muestra carga hasta recibir la lista', () => {
  vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => undefined));
  render(<ConsultarSalaDeEsperaPage zona={zona} />);
  expect(screen.getByRole('status')).toHaveTextContent('Cargando sala de espera');
});

it('Muestra el estado vacío en una sede sin pacientes', async () => {
  abrir({ [ruta]: lista() });
  expect(
    await screen.findByText('No hay pacientes en la sala de espera de esta sede.'),
  ).toBeInTheDocument();
});

it('Muestra el mensaje de carga y permite reintentar', async () => {
  abrir({
    [ruta]: vi
      .fn()
      .mockReturnValueOnce(
        error(422, 'ERROR_INESPERADO', 'No se pudieron recuperar los pacientes.'),
      )
      .mockReturnValue(lista(cita)),
  });
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No se pudieron recuperar los pacientes.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Luna')).toBeInTheDocument();
});
