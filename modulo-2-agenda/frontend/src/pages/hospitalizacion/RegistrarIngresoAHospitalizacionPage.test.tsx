// Feature M2-012
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import { RUTA_INGRESO_HOSPITALIZACION } from '../../lib/roles';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
import { RegistrarIngresoAHospitalizacionPage } from './RegistrarIngresoAHospitalizacionPage';

const mascotaId = 'a2b3653d-8a12-4369-8127-d8b5229e7861';
const atencionId = '12db24d6-3260-4e67-8773-0e3b61d72c97';
const rutaFicha = `GET /api/pacientes/mascotas/${mascotaId}`;
const jaulaGeneral = { jaulaId: 'g-1', codigo: 'G-03', area: 'GENERAL', tamanoMaximo: 'MEDIANO' };
const jaulaAislamiento = {
  jaulaId: 'a-1',
  codigo: 'A-01',
  area: 'AISLAMIENTO',
  tamanoMaximo: 'GRANDE',
};
const tutor = { nombre: 'Ana Gómez', tipoDocumento: 'CC', numeroDocumento: '10823' };
const mascota = { mascotaId, nombre: 'Luna', numeroHistoria: 'HC-000001', estado: 'ACTIVA' };

beforeEach(() => {
  sessionStorage.clear();
  guardarSedeActiva('s-1');
});

afterEach(() => vi.restoreAllMocks());

function abrir(
  ruta = RUTA_INGRESO_HOSPITALIZACION,
  rutas: Record<string, Ruta> = {},
  zona = 'America/Bogota',
) {
  const llamadas = instalarFetch({
    'GET /api/pacientes/mascotas': {
      status: 200,
      body: { items: [{ ...mascota, tutor }], pagina: 1, tamanoPagina: 20, total: 1 },
    },
    [rutaFicha]: {
      status: 200,
      body: { mascota: { ...mascota, alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }] }, tutor },
    },
    'GET /api/jaulas': ({ query }) => ({
      status: 200,
      body: {
        items:
          query.get('area') === 'AISLAMIENTO'
            ? [jaulaAislamiento]
            : [jaulaGeneral, jaulaAislamiento],
      },
    }),
    'POST /api/hospitalizaciones': {
      status: 201,
      body: {
        hospitalizacionId: 'h-1',
        tramoId: 't-1',
        ingresoEn: '2026-12-12T11:35:00-05:00',
        version: 1,
      },
    },
    ...rutas,
  });
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <RegistrarIngresoAHospitalizacionPage zona={zona} />
    </MemoryRouter>,
  );
  return llamadas;
}

async function guardarIngreso() {
  await screen.findByText('Alergia · Penicilina');
  await screen.findByRole('option', { name: /G-03/ });
  fireEvent.change(screen.getByRole('combobox', { name: 'Jaula' }), { target: { value: 'g-1' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Motivo' }), {
    target: { value: 'Observación' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar ingreso' }));
}

it('Busca y elige la mascota, con tutor, documento y alertas', async () => {
  const llamadas = abrir();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Luna' } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar mascota' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Elegir a Luna' }));
  expect(await screen.findByText('Alergia · Penicilina')).toBeInTheDocument();
  expect(screen.getByText('Documento del tutor CC 10823')).toBeInTheDocument();
  expect(screen.getByText(/Tutor Ana Gómez/)).toBeInTheDocument();
  expect(llamadas.find((p) => p.path === '/api/pacientes/mascotas')?.query.get('q')).toBe('Luna');
});

it('Al marcar Caso infeccioso se consultan solo jaulas disponibles de aislamiento', async () => {
  const llamadas = abrir();
  await screen.findByRole('option', { name: /G-03/ });
  fireEvent.change(screen.getByRole('combobox', { name: 'Jaula' }), { target: { value: 'g-1' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Caso infeccioso' }));
  await screen.findByRole('option', { name: /A-01/ });
  expect(screen.queryByRole('option', { name: /G-03/ })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Jaula' })).toHaveValue('');
  const ultima = llamadas.filter((p) => p.path === '/api/jaulas').at(-1);
  expect(ultima?.query.get('area')).toBe('AISLAMIENTO');
  expect(ultima?.query.get('soloDisponibles')).toBe('true');
  expect(ultima?.headers['X-Sede-Id']).toBe('s-1');
});

it('El enlace precarga la mascota y envía la atención, muestra la hora de la clínica y recarga las jaulas', async () => {
  const zona =
    Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Tokyo'
      ? 'America/Bogota'
      : 'Asia/Tokyo';
  const hora = zona === 'Asia/Tokyo' ? '01:35' : '11:35';
  const llamadas = abrir(
    `${RUTA_INGRESO_HOSPITALIZACION}?mascotaId=${mascotaId}&atencionId=${atencionId}`,
    {},
    zona,
  );
  expect(await screen.findByText('Alergia · Penicilina')).toBeInTheDocument();
  await screen.findByRole('option', { name: /G-03/ });
  fireEvent.change(screen.getByRole('combobox', { name: 'Jaula' }), { target: { value: 'g-1' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Motivo' }), {
    target: { value: 'Observación' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Diagnóstico de ingreso' }), {
    target: { value: 'Control posoperatorio' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar ingreso' }));
  expect(
    await screen.findByText(`Luna quedó hospitalizada en G-03 desde las ${hora}`),
  ).toBeInTheDocument();
  expect(llamadas.find((p) => p.method === 'POST')).toMatchObject({
    path: '/api/hospitalizaciones',
    headers: { 'X-Sede-Id': 's-1' },
    body: {
      mascotaId,
      atencionId,
      jaulaId: 'g-1',
      motivo: 'Observación',
      diagnosticoIngreso: 'Control posoperatorio',
      infeccioso: false,
    },
  });
  await waitFor(() => expect(llamadas.filter((p) => p.path === '/api/jaulas')).toHaveLength(2));
});

it('El enlace con una atención no válida muestra un aviso y registra el ingreso sin atención', async () => {
  const llamadas = abrir(
    `${RUTA_INGRESO_HOSPITALIZACION}?mascotaId=${mascotaId}&atencionId=invalido`,
  );
  await guardarIngreso();
  expect(await screen.findByText(/Luna quedó hospitalizada/)).toBeInTheDocument();
  expect(
    screen.getByText(
      'El enlace trae una atención no válida; el ingreso se registrará sin atención.',
    ),
  ).toBeInTheDocument();
  const ingreso = llamadas.find((p) => p.method === 'POST' && p.path === '/api/hospitalizaciones');
  expect(ingreso?.body).toMatchObject({ mascotaId, jaulaId: 'g-1' });
  expect(ingreso?.body).not.toHaveProperty('atencionId');
});

it('Muestra ErrorApi.mensaje cuando el POST devuelve REQUIERE_AISLAMIENTO', async () => {
  const mensaje = 'Un caso infeccioso solo va a jaulas de aislamiento.';
  abrir(`${RUTA_INGRESO_HOSPITALIZACION}?mascotaId=${mascotaId}`, {
    'POST /api/hospitalizaciones': error(409, 'REQUIERE_AISLAMIENTO', mensaje),
  });
  await guardarIngreso();
  expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
});

it('Muestra JAULA_OCUPADA y vuelve a pedir las jaulas disponibles', async () => {
  const mensaje = 'La jaula tiene un paciente.';
  const listarJaulas = vi
    .fn()
    .mockReturnValueOnce({ status: 200, body: { items: [jaulaGeneral] } })
    .mockReturnValue({ status: 200, body: { items: [] } });
  const llamadas = abrir(`${RUTA_INGRESO_HOSPITALIZACION}?mascotaId=${mascotaId}`, {
    'GET /api/jaulas': listarJaulas,
    'POST /api/hospitalizaciones': error(409, 'JAULA_OCUPADA', mensaje),
  });
  await guardarIngreso();
  expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
  expect(
    await screen.findByText('No hay jaulas disponibles para este ingreso.'),
  ).toBeInTheDocument();
  expect(
    llamadas.map(({ method, path }) => `${method} ${path}`).filter((ruta) => ruta !== rutaFicha),
  ).toEqual(['GET /api/jaulas', 'POST /api/hospitalizaciones', 'GET /api/jaulas']);
});

it.each([
  ['inválida', 'invalido', 404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe en la clínica.'],
  ['inexistente', mascotaId, 404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe en la clínica.'],
  [
    'M1 no disponible',
    mascotaId,
    424,
    'PACIENTES_NO_DISPONIBLE',
    'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.',
  ],
])(
  'Muestra ErrorApi.mensaje para una mascota %s y permite buscar otra',
  async (_caso, id, http, codigo, mensaje) => {
    abrir(`${RUTA_INGRESO_HOSPITALIZACION}?mascotaId=${id}`, {
      [`GET /api/pacientes/mascotas/${id}`]: error(http, codigo, mensaje),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar ingreso' })).toBeDisabled();
  },
);

it('Recarga las jaulas al cambiar la sede activa', async () => {
  const llamadas = abrir();
  await screen.findByRole('option', { name: /G-03/ });
  act(() => guardarSedeActiva('s-2'));
  await waitFor(() =>
    expect(
      llamadas.filter((p) => p.path === '/api/jaulas').map((p) => p.headers['X-Sede-Id']),
    ).toEqual(['s-1', 's-2']),
  );
});

it.each([
  ['VETERINARIO', true],
  ['ADMIN_CLINICA', false],
  ['RECEPCIONISTA', false],
] as const)('Menú y acceso directo para %s', async (rol, visible) => {
  instalarFetch({
    'GET /api/sedes': {
      status: 200,
      body: { items: [{ sedeId: 's-1', nombre: 'Sede principal' }] },
    },
    'GET /api/clinica': { status: 200, body: { nombre: 'Clínica' } },
    'GET /api/jaulas': { status: 200, body: { items: [] } },
  });
  renderizarApp(RUTA_INGRESO_HOSPITALIZACION, sesionDePrueba({ roles: [rol] }));
  const menu = await screen.findByRole('navigation', { name: 'Secciones' });
  const enlace = within(menu).queryByRole('link', { name: 'Ingreso a hospitalización' });
  const titulo = screen.queryByRole('heading', { name: 'Ingreso a hospitalización' });
  if (visible) {
    expect(enlace).toHaveAttribute('href', RUTA_INGRESO_HOSPITALIZACION);
    expect(titulo).toBeInTheDocument();
  } else {
    expect(enlace).not.toBeInTheDocument();
    expect(titulo).not.toBeInTheDocument();
  }
});
