// Feature M2-008
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CitaAgenda, DetalleCita } from '../../api/agenda';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
import { ReprogramarOCancelarCita } from './components/ReprogramarOCancelarCita';
import { RegistrarLlegadaDelPacientePage } from './RegistrarLlegadaDelPacientePage';

const zona = 'America/Bogota';
const inicio = '2026-12-21T10:00:00-05:00';
const cita = {
  citaId: 'cita-1',
  tipo: 'PROGRAMADA',
  estado: 'PROGRAMADA',
  inicio,
  fin: '2026-12-21T10:30:00-05:00',
  mascota: { mascotaId: 'mascota-1', nombre: 'Luna' },
  tutorNombre: 'Ana Pérez',
  veterinario: { veterinarioId: 'vet-1', nombre: 'Dra. Gómez', activo: true },
  servicio: { servicioId: 'servicio-1', nombre: 'Consulta general' },
  llegadaEn: null,
  version: 7,
} satisfies CitaAgenda;

const agenda = (...items: CitaAgenda[]) => ({
  status: 200,
  body: { items, veterinarios: [], franjas: [], bloqueos: [] },
});

beforeEach(() => {
  sessionStorage.clear();
  guardarSedeActiva('s-1');
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-12-21T10:20:00-05:00'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function abrir(rutas: Record<string, Ruta> = {}, zonaHoraria = zona) {
  const llamadas = instalarFetch({ 'GET /api/citas': agenda(cita), ...rutas });
  render(<RegistrarLlegadaDelPacientePage zona={zonaHoraria} />);
  return llamadas;
}

it('Muestra el estado de carga mientras espera la agenda', () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
  render(<RegistrarLlegadaDelPacientePage zona={zona} />);
  expect(screen.getByRole('status')).toHaveTextContent('Cargando citas del día');
});

it('Muestra el estado vacío cuando la sede no tiene citas', async () => {
  abrir({ 'GET /api/citas': agenda() });
  expect(await screen.findByText('No hay citas para hoy en esta sede.')).toBeInTheDocument();
});

it('Muestra el mensaje de ErrorApi y permite volver a consultar', async () => {
  const responder = vi
    .fn()
    .mockReturnValueOnce(error(403, 'SEDE_NO_PERMITIDA', 'No tiene acceso a la sede seleccionada.'))
    .mockReturnValue(agenda(cita));
  abrir({ 'GET /api/citas': responder });
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'No tiene acceso a la sede seleccionada.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Luna')).toBeInTheDocument();
});

it('Solo PROGRAMADA tiene acciones y No asistió aparece a los 15 minutos exactos', async () => {
  vi.setSystemTime(new Date('2026-12-21T10:14:59-05:00'));
  const restantes = ['EN_SALA', 'EN_ATENCION', 'ATENDIDA', 'CANCELADA', 'NO_ASISTIO'].map(
    (estado) => ({
      ...cita,
      estado,
      citaId: estado,
      mascota: { ...cita.mascota, nombre: estado },
    }),
  );
  abrir({ 'GET /api/citas': agenda(cita, ...restantes) });
  const fila = (await screen.findByText('Luna')).closest('tr')!;
  expect(fila).toHaveTextContent('10:00');
  expect(fila).toHaveTextContent('Ana Pérez');
  expect(fila).toHaveTextContent('Consulta general');
  expect(fila).toHaveTextContent('Dra. Gómez');
  expect(
    within(fila).getByRole('button', { name: 'Registrar llegada de Luna, 10:00' }),
  ).toBeEnabled();
  expect(screen.getAllByRole('button', { name: /^Registrar llegada/ })).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /^No asistió/ })).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1_000));
  expect(screen.getAllByRole('button', { name: /^No asistió/ })).toHaveLength(1);
  expect(within(fila).getByRole('button', { name: 'No asistió · Luna, 10:00' })).toBeEnabled();
});

it.each([
  ['llegada', 'Registrar llegada de Luna, 10:00', 'EN_SALA', 'En sala'],
  ['inasistencia', 'No asistió · Luna, 10:00', 'NO_ASISTIO', 'No asistió'],
] as const)(
  'Confirma %s con la versión de la agenda y refresca la sede',
  async (accion, boton, estado, etiqueta) => {
    let actual = cita as CitaAgenda;
    const llamadas = abrir({
      'GET /api/citas': () => agenda(actual),
      [`PATCH /api/citas/cita-1/${accion}`]: () => {
        actual = { ...cita, estado, version: 8 };
        return { status: 200, body: { estado, version: 8 } };
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: boton }));
    await waitFor(() => {
      expect(screen.getByText(etiqueta)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Registrar llegada/ })).not.toBeInTheDocument();
    });
    expect(llamadas.filter(({ method }) => method === 'GET')).toHaveLength(2);
    expect(llamadas[1]).toMatchObject({
      method: 'PATCH',
      headers: { 'X-Sede-Id': 's-1' },
      body: { version: 7 },
    });
  },
);

it('Conserva la tabla y la confirmación de llegada mientras recarga la agenda', async () => {
  const llegadaEn = '2026-12-21T10:20:00-05:00';
  const llamadas = abrir({
    'GET /api/citas': vi
      .fn()
      .mockReturnValueOnce(agenda(cita))
      .mockReturnValue(agenda({ ...cita, estado: 'EN_SALA', llegadaEn, version: 8 })),
    'PATCH /api/citas/cita-1/llegada': {
      status: 200,
      body: { estado: 'EN_SALA', llegadaEn, version: 8 },
    },
  });
  const boton = await screen.findByRole('button', { name: 'Registrar llegada de Luna, 10:00' });
  const tabla = screen.getByRole('table', { name: 'Citas de hoy' });
  let continuarRecarga!: () => void;
  const espera = new Promise<void>((resolve) => {
    continuarRecarga = resolve;
  });
  const fetchSimulado = vi.mocked(fetch);
  const responder = fetchSimulado.getMockImplementation()!;
  fetchSimulado.mockImplementation(async (input, init) => {
    if (init?.method !== 'PATCH') await espera;
    return responder(input, init);
  });

  fireEvent.click(boton);
  await waitFor(() => expect(fetchSimulado).toHaveBeenCalledTimes(3));
  expect(llamadas).toHaveLength(2);
  expect(screen.getByRole('table', { name: 'Citas de hoy' })).toBe(tabla);
  expect(within(tabla).getByText('Programada')).toBeInTheDocument();
  expect(screen.queryByText('Cargando citas del día…')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Llegada registrada.');
  expect(boton).toBeDisabled();

  continuarRecarga();
  expect(await within(tabla).findByText('En sala')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Llegada registrada.');
});

it('VERSION_EN_CONFLICTO conserva el mensaje, recarga y usa el estado actualizado', async () => {
  const responder = vi
    .fn()
    .mockReturnValueOnce(agenda(cita))
    .mockReturnValue(agenda({ ...cita, estado: 'CANCELADA', version: 8 }));
  abrir({
    'GET /api/citas': responder,
    'PATCH /api/citas/cita-1/llegada': error(
      409,
      'VERSION_EN_CONFLICTO',
      'Otra persona actualizó la cita.',
    ),
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar llegada de Luna, 10:00' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Otra persona actualizó la cita.');
  expect(await screen.findByText('Cancelada')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Otra persona actualizó la cita.');
  expect(responder).toHaveBeenCalledTimes(2);
});

it('Consulta desde y hasta el día local de la clínica y muestra la hora en esa zona', async () => {
  vi.setSystemTime(new Date('2026-12-22T05:15:00Z'));
  const llamadas = abrir({}, 'America/Los_Angeles');
  expect(await screen.findByText('Luna')).toBeInTheDocument();
  expect(screen.getByText('21 dic 2026')).toBeInTheDocument();
  expect(screen.getByText('07:00')).toBeInTheDocument();
  expect(Object.fromEntries(llamadas[0].query)).toEqual({
    desde: '2026-12-21',
    hasta: '2026-12-21',
  });
});

it('Recarga al cambiar de sede y muestra las citas en el orden de la agenda', async () => {
  const segunda = { ...cita, citaId: 'cita-2', mascota: { mascotaId: 'm-2', nombre: 'Río' } };
  const llamadas = abrir({
    'GET /api/citas': ({ headers }) =>
      headers['X-Sede-Id'] === 's-1'
        ? agenda(cita, { ...segunda, inicio: '2026-12-21T11:00:00-05:00' })
        : agenda({ ...cita, mascota: { ...cita.mascota, nombre: 'Sol' } }),
  });
  await screen.findByText('Luna');
  const filas = within(screen.getByRole('table', { name: 'Citas de hoy' })).getAllByRole('row');
  expect(filas[1]).toHaveTextContent('Luna');
  expect(filas[2]).toHaveTextContent('Río');
  expect(
    within(filas[1]).getByRole('button', { name: 'Registrar llegada de Luna, 10:00' }),
  ).toBeEnabled();
  expect(
    within(filas[2]).getByRole('button', { name: 'Registrar llegada de Río, 11:00' }),
  ).toBeEnabled();
  act(() => guardarSedeActiva('s-2'));
  expect(screen.getByRole('status')).toHaveTextContent('Cargando citas del día');
  expect(screen.queryByRole('table', { name: 'Citas de hoy' })).not.toBeInTheDocument();
  expect(await screen.findByText('Sol')).toBeInTheDocument();
  expect(screen.queryByText('Luna')).not.toBeInTheDocument();
  expect(llamadas.map(({ headers }) => headers['X-Sede-Id'])).toEqual(['s-1', 's-2']);
});

it.each(['RECEPCIONISTA', 'ADMIN_CLINICA'])(
  '%s puede abrir Llegadas del día y ve el enlace',
  async (rol) => {
    instalarFetch({
      'GET /api/sedes': {
        status: 200,
        body: { items: [{ sedeId: 's-1', nombre: 'Centro', activa: true }] },
      },
      'GET /api/citas': agenda(),
    });
    renderizarApp('/recepcion', sesionDePrueba({ roles: [rol] }));
    expect(await screen.findByRole('heading', { name: 'Llegadas del día' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Llegadas del día' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
);

it.each(['VETERINARIO', 'CAJERO'])('%s no accede a /recepcion ni ve el enlace', async (rol) => {
  const llamadas = instalarFetch({});
  renderizarApp('/recepcion', sesionDePrueba({ roles: [rol] }));
  await screen.findByRole('main');
  expect(screen.queryByRole('heading', { name: 'Llegadas del día' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Llegadas del día' })).not.toBeInTheDocument();
  expect(llamadas.some(({ path }) => path === '/api/citas')).toBe(false);
});

it('El historial de M2-007 muestra la etiqueta Inasistencia', async () => {
  const detalle: DetalleCita = {
    ...cita,
    estado: 'NO_ASISTIO',
    mascota: { ...cita.mascota, especie: 'Canino', alertas: [] },
    tutor: { tutorId: 't-1', nombre: cita.tutorNombre, email: null, telefono: null },
    motivo: null,
    notas: null,
  };
  instalarFetch({
    'GET /api/citas/cita-1/cambios': {
      status: 200,
      body: {
        items: [
          {
            cambioId: 'inasistencia-1',
            tipo: 'INASISTENCIA',
            inicioAnterior: inicio,
            inicioNuevo: null,
            veterinarioAnterior: cita.veterinario,
            veterinarioNuevo: null,
            motivo: null,
            observacion: null,
            registradoPor: { usuarioId: 'u-1', nombre: 'Ana Pérez' },
            registradoEn: '2026-12-21T10:20:00-05:00',
          },
        ],
      },
    },
  });
  render(
    <ReprogramarOCancelarCita
      cita={detalle}
      zona={zona}
      sede="s-1"
      veterinarios={[]}
      puedeProgramar
      recargando={false}
      onCambio={vi.fn()}
      onConflicto={vi.fn()}
    />,
  );
  expect(await screen.findByText('Inasistencia')).toBeInTheDocument();
});
