// Feature M2-007
// Feature M2-008
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CitaAgenda, DetalleCita } from '../../../api/agenda';
import type { CambioCita } from '../../../api/cambios-cita';
import { formatearFechaHora } from '../../../lib/fechas';
import {
  error,
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type Ruta,
} from '../../../test/helpers';

const zona = 'America/Bogota';
const veterinario = { veterinarioId: 'vet-1', nombre: 'Dra. Gómez', activo: true };
const otro = { veterinarioId: 'vet-2', nombre: 'Dr. Ruiz', activo: true };
const inicio = '2026-12-21T10:00:00-05:00';
const nuevaHora = '2026-12-21T15:00:00-05:00';
const fin = '2026-12-21T15:30:00-05:00';
const marca = '2026-12-21T09:00:00-05:00';
const base: CitaAgenda = {
  citaId: 'cita-1',
  tipo: 'PROGRAMADA',
  estado: 'PROGRAMADA',
  inicio,
  fin: '2026-12-21T10:30:00-05:00',
  mascota: { mascotaId: 'mascota-1', nombre: 'Luna' },
  tutorNombre: 'Lucía Pérez',
  veterinario,
  servicio: { servicioId: 'servicio-1', nombre: 'Consulta general' },
  version: 1,
};

const detalle: DetalleCita = {
  ...base,
  mascota: { ...base.mascota, especie: 'Canino', alertas: [] },
  tutor: { tutorId: 'tutor-1', nombre: 'Lucía Pérez', email: null, telefono: null },
  motivo: null,
  notas: null,
  llegadaEn: null,
  version: 1,
};

const espacio = {
  inicio: nuevaHora,
  fin,
  veterinarioId: veterinario.veterinarioId,
  veterinarioNombre: veterinario.nombre,
};
const reprogramado: CambioCita = {
  cambioId: 'cambio-1',
  tipo: 'REPROGRAMACION',
  inicioAnterior: inicio,
  inicioNuevo: nuevaHora,
  veterinarioAnterior: veterinario,
  veterinarioNuevo: veterinario,
  motivo: null,
  observacion: null,
  registradoPor: { usuarioId: 'u-1', nombre: 'Ana Pérez' },
  registradoEn: marca,
};
const cancelado: CambioCita = {
  ...reprogramado,
  cambioId: 'cambio-2',
  tipo: 'CANCELACION',
  inicioAnterior: null,
  inicioNuevo: null,
  veterinarioAnterior: null,
  veterinarioNuevo: null,
  motivo: 'SOLICITUD_TUTOR',
  registradoPor: { usuarioId: 'u-2', nombre: 'Luis Cruz' },
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(marca));
});
afterEach(() => vi.useRealTimers());

async function abrir(
  rol = 'RECEPCIONISTA',
  estado = 'PROGRAMADA',
  rutas: Record<string, Ruta> = {},
) {
  const llamadas = instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
    'GET /api/sedes': {
      status: 200,
      body: { items: [{ sedeId: 's-1', nombre: 'Centro', activa: true }] },
    },
    'GET /api/veterinarios': { status: 200, body: { items: [veterinario, otro] } },
    'GET /api/citas': {
      status: 200,
      body: {
        items: [{ ...base, estado }],
        veterinarios: [veterinario, otro],
        franjas: [],
        bloqueos: [],
      },
    },
    'GET /api/citas/cita-1': { status: 200, body: { ...detalle, estado } },
    'GET /api/citas/cita-1/cambios': { status: 200, body: { items: [] } },
    'GET /api/disponibilidad': { status: 200, body: { duracionMin: 30, espacios: [espacio] } },
    ...rutas,
  });
  renderizarApp(
    '/agenda',
    sesionDePrueba({ roles: [rol], usuarioId: veterinario.veterinarioId, zonaHoraria: zona }),
  );
  const usuario = userEvent.setup();
  await usuario.click(await screen.findByRole('button', { name: /^Luna,/ }));
  const panel = within(await screen.findByRole('dialog'));
  await panel.findByRole('heading', { name: 'Historial de cambios' });
  return { usuario, panel, llamadas };
}

it.each([
  ['RECEPCIONISTA', 'PROGRAMADA', true, true],
  ['ADMIN_CLINICA', 'PROGRAMADA', true, true],
  ['RECEPCIONISTA', 'EN_SALA', false, true],
  ['RECEPCIONISTA', 'EN_ATENCION', false, false],
  ['RECEPCIONISTA', 'ATENDIDA', false, false],
  ['RECEPCIONISTA', 'CANCELADA', false, false],
  ['RECEPCIONISTA', 'NO_ASISTIO', false, false],
  ['VETERINARIO', 'PROGRAMADA', false, false],
])('Muestra las acciones según rol %s y estado %s', async (rol, estado, mover, cancelar) => {
  const { panel } = await abrir(rol, estado);
  expect(!!panel.queryByRole('button', { name: 'Reprogramar cita' })).toBe(mover);
  expect(!!panel.queryByRole('button', { name: 'Cancelar cita' })).toBe(cancelar);
});

it('Reprogramar consulta el servicio y la sede, usa la respuesta y refresca agenda e historial', async () => {
  const nuevo = { ...detalle, version: 2, inicio: nuevaHora, fin };
  let cambiado = false;
  const { usuario, panel, llamadas } = await abrir('RECEPCIONISTA', 'PROGRAMADA', {
    'GET /api/citas': () => ({
      status: 200,
      body: {
        items: [cambiado ? { ...base, inicio: nuevaHora, fin } : base],
        veterinarios: [veterinario],
        franjas: [],
        bloqueos: [],
      },
    }),
    'PATCH /api/citas/cita-1/reprogramar': () => {
      cambiado = true;
      return { status: 200, body: nuevo };
    },
    'GET /api/citas/cita-1/cambios': () => ({
      status: 200,
      body: { items: cambiado ? [reprogramado] : [] },
    }),
  });
  await usuario.click(panel.getByRole('button', { name: 'Reprogramar cita' }));
  await usuario.selectOptions(await panel.findByLabelText(/Nuevo horario/), nuevaHora);
  await usuario.click(panel.getByRole('button', { name: 'Confirmar reprogramación' }));
  await panel.findByText('Reprogramación');
  expect(panel.getByText(formatearFechaHora(nuevaHora, zona), { exact: true })).toBeInTheDocument();
  await screen.findByRole('button', { name: /^Luna,.*15:00/ });

  const consulta = llamadas.find((llamada) => llamada.path === '/api/disponibilidad');
  expect(Object.fromEntries(consulta!.query)).toEqual({
    fecha: '2026-12-21',
    servicioId: 'servicio-1',
    veterinarioId: 'vet-1',
    citaId: 'cita-1',
  });
  expect(consulta?.headers['X-Sede-Id']).toBe('s-1');
  const peticion = llamadas.find((llamada) => llamada.method === 'PATCH');
  expect(peticion?.body).toEqual({ inicio: nuevaHora, version: 1 });
  expect(peticion?.headers).not.toHaveProperty('X-Sede-Id');
  expect(llamadas.filter((llamada) => llamada.path === '/api/citas')).toHaveLength(2);
  expect(llamadas.filter((llamada) => llamada.path === '/api/citas/cita-1')).toHaveLength(1);
});

it('Muestra el mensaje de HORARIO_OCUPADO al reprogramar', async () => {
  const mensaje = 'El veterinario ya tiene una cita que se cruza con ese espacio.';
  const { usuario, panel } = await abrir('ADMIN_CLINICA', 'PROGRAMADA', {
    'PATCH /api/citas/cita-1/reprogramar': error(409, 'HORARIO_OCUPADO', mensaje),
  });
  await usuario.click(panel.getByRole('button', { name: 'Reprogramar cita' }));
  await usuario.selectOptions(await panel.findByLabelText(/Nuevo horario/), nuevaHora);
  await usuario.click(panel.getByRole('button', { name: 'Confirmar reprogramación' }));
  expect(await panel.findByText(mensaje)).toBeInTheDocument();
});

it('Cancelar con OTRO exige observación y excluye mascota inactivada de la lista', async () => {
  const { usuario, panel, llamadas } = await abrir('RECEPCIONISTA', 'EN_SALA', {
    'PATCH /api/citas/cita-1/cancelar': {
      status: 200,
      body: { ...detalle, version: 2, estado: 'CANCELADA' },
    },
  });
  await usuario.click(panel.getByRole('button', { name: 'Cancelar cita' }));
  const motivo = panel.getByLabelText(/Motivo de cancelación/);
  expect(
    within(motivo).queryByRole('option', { name: 'Mascota inactivada' }),
  ).not.toBeInTheDocument();
  await usuario.selectOptions(motivo, 'OTRO');
  await usuario.type(panel.getByLabelText(/Observación/), '   ');
  await usuario.click(panel.getByRole('button', { name: 'Confirmar cancelación' }));
  expect(panel.getByText('Escriba una observación para el motivo Otro.')).toBeInTheDocument();
  expect(llamadas.some((llamada) => llamada.method === 'PATCH')).toBe(false);
  await usuario.type(panel.getByLabelText(/Observación/), 'Cambio de planes');
  await usuario.click(panel.getByRole('button', { name: 'Confirmar cancelación' }));
  expect(await panel.findByText('Cancelada', { exact: true })).toBeInTheDocument();
  expect(llamadas.find((llamada) => llamada.method === 'PATCH')?.body).toEqual({
    motivo: 'OTRO',
    observacion: 'Cambio de planes',
    version: 1,
  });
});

it('VERSION_EN_CONFLICTO muestra el mensaje y vuelve a cargar el detalle', async () => {
  const mensaje = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
  let consultas = 0;
  const { usuario, panel } = await abrir('RECEPCIONISTA', 'PROGRAMADA', {
    'GET /api/citas/cita-1': () => ({
      status: 200,
      body: ++consultas === 1 ? detalle : { ...detalle, version: 2, estado: 'ATENDIDA' },
    }),
    'PATCH /api/citas/cita-1/cancelar': error(409, 'VERSION_EN_CONFLICTO', mensaje),
  });
  await usuario.click(panel.getByRole('button', { name: 'Cancelar cita' }));
  await usuario.click(panel.getByRole('button', { name: 'Confirmar cancelación' }));
  expect(await panel.findByText(mensaje)).toBeInTheDocument();
  expect(await panel.findByText('Atendida', { exact: true })).toBeInTheDocument();
  expect(consultas).toBe(2);
});

it('El veterinario lee el historial con autores, fechas, hora anterior y motivo', async () => {
  const { panel, llamadas } = await abrir('VETERINARIO', 'CANCELADA', {
    'GET /api/citas/cita-1/cambios': { status: 200, body: { items: [reprogramado, cancelado] } },
  });
  const historial = within(panel.getByRole('region', { name: 'Historial de cambios' }));
  await waitFor(() => expect(historial.getAllByRole('listitem')).toHaveLength(2));
  const [primero, segundo] = historial.getAllByRole('listitem');
  expect(primero).toHaveTextContent('Ana Pérez');
  expect(primero).toHaveTextContent(formatearFechaHora(marca, zona));
  expect(primero).toHaveTextContent('Hora anterior ' + formatearFechaHora(inicio, zona));
  expect(segundo).toHaveTextContent('Luis Cruz');
  expect(segundo).toHaveTextContent('Solicitud del tutor');
  expect(llamadas.find((llamada) => llamada.path.endsWith('/cambios'))?.headers).not.toHaveProperty(
    'X-Sede-Id',
  );
});

it('La fila de inasistencia muestra el autor, el registro y la hora de la cita', async () => {
  const inasistencia: CambioCita = {
    ...reprogramado,
    tipo: 'INASISTENCIA',
    inicioNuevo: null,
    veterinarioNuevo: null,
    registradoEn: '2026-12-21T10:20:00-05:00',
  };
  const { panel } = await abrir('RECEPCIONISTA', 'NO_ASISTIO', {
    'GET /api/citas/cita-1/cambios': { status: 200, body: { items: [inasistencia] } },
  });
  const historial = within(panel.getByRole('region', { name: 'Historial de cambios' }));
  const fila = await historial.findByRole('listitem');
  expect(fila).toHaveTextContent(
    /^InasistenciaAna Pérez · 21 dic 2026 · 10:20Hora de la cita 21 dic 2026 · 10:00$/,
  );
});
