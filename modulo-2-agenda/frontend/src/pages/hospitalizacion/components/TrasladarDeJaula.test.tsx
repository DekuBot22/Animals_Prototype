// Feature M2-014
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TableroHospitalizacion } from '../../../api/hospitalizacion';
import { guardarSedeActiva } from '../../../auth/sedeActiva';
import { error, instalarFetch, type Ruta } from '../../../test/helpers';
import { ConsultarTableroDeHospitalizacionPage } from '../ConsultarTableroDeHospitalizacionPage';

const rutaTablero = '/api/hospitalizacion/tablero';
const rutaDetalle = '/api/hospitalizaciones/h-1';
const rutaTraslado = rutaDetalle + '/traslados';
const rutaJaulas = '/api/jaulas';
const jaulasDisponibles = [
  { jaulaId: 'origen', codigo: 'G-03', area: 'GENERAL', tamanoMaximo: 'MEDIANO' },
  { jaulaId: 'g-1', codigo: 'G-05', area: 'GENERAL', tamanoMaximo: 'MEDIANO' },
  { jaulaId: 'a-1', codigo: 'A-01', area: 'AISLAMIENTO', tamanoMaximo: 'GRANDE' },
  { jaulaId: 'a-2', codigo: 'A-02', area: 'AISLAMIENTO', tamanoMaximo: 'PEQUENO' },
];
const mascota = { mascotaId: 'm-1', nombre: 'Luna', especieNombre: 'Canino' };
const base = {
  hospitalizacionId: 'h-1',
  mascota,
  tutorNombre: 'Andrea',
  ingresoEn: '2026-11-29T23:50:00-05:00',
  noches: 2,
  alertas: [],
  veterinario: { veterinarioId: 'u-1', nombre: 'Ana' },
  requiereAlta: false,
  motivoRequiereAlta: null,
  urlEvolucion: 'https://pacientes.example.com/atenciones',
};

beforeEach(() => {
  sessionStorage.clear();
  guardarSedeActiva('s-1');
});

afterEach(() => vi.restoreAllMocks());

function preparar({
  veterinario = true,
  infeccioso = false,
  post,
}: {
  veterinario?: boolean;
  infeccioso?: boolean;
  post?: Ruta;
} = {}) {
  const ocupante = { ...base, infeccioso };
  const areas: TableroHospitalizacion['areas'] = [
    {
      area: 'GENERAL',
      jaulas: [
        { jaulaId: 'origen', codigo: 'G-03', estado: 'ACTIVA', ocupante },
        { jaulaId: 'g-1', codigo: 'G-05', estado: 'ACTIVA', ocupante: null },
      ],
    },
  ];
  let lecturasDetalle = 0;
  const llamadas = instalarFetch({
    ['GET ' + rutaTablero]: { status: 200, body: { areas } },
    ['GET ' + rutaDetalle]: () => ({
      status: 200,
      body: {
        ...ocupante,
        estado: 'ACTIVA',
        version: 7 + lecturasDetalle++,
        tramos: [{ jaulaId: 'origen', hasta: null }],
      },
    }),
    ['GET ' + rutaJaulas]: ({ query }) => ({
      status: 200,
      body: {
        items: jaulasDisponibles.filter(
          ({ area }) => !query.has('area') || area === query.get('area'),
        ),
      },
    }),
    ['POST ' + rutaTraslado]: post ?? { status: 201, body: { tramoId: 't-2', version: 8 } },
  });
  render(
    <ConsultarTableroDeHospitalizacionPage
      zona="America/Bogota"
      esVeterinario={veterinario}
      puedeVerHistorial={false}
    />,
  );
  return llamadas;
}

async function abrirFormulario() {
  fireEvent.click(await screen.findByRole('button', { name: 'Trasladar' }));
  return within(await screen.findByRole('dialog', { name: 'Trasladar a Luna' }));
}

async function enviar(formulario: Awaited<ReturnType<typeof abrirFormulario>>, codigo = /A-01/) {
  const opcion = (await formulario.findByRole('option', { name: codigo })) as HTMLOptionElement;
  fireEvent.change(formulario.getByLabelText(/Jaula destino/), { target: { value: opcion.value } });
  fireEvent.change(formulario.getByLabelText(/Motivo/), {
    target: { value: '  Aislamiento preventivo  ' },
  });
  fireEvent.click(formulario.getByRole('button', { name: 'Confirmar traslado' }));
}

it('Muestra Trasladar al veterinario en la jaula ocupada', async () => {
  preparar();
  expect(await screen.findAllByRole('button', { name: 'Trasladar' })).toHaveLength(1);
  const vacia = (await screen.findByRole('heading', { name: 'G-05' })).closest('article')!;
  expect(within(vacia).queryByRole('button', { name: 'Trasladar' })).toBeNull();
});

it('Oculta Trasladar sin el rol veterinario', async () => {
  preparar({ veterinario: false });
  await screen.findByText('Luna · Canino');
  expect(screen.queryByRole('button', { name: 'Trasladar' })).toBeNull();
});

it('Ofrece jaulas disponibles y solicita solo aislamiento al marcar Caso infeccioso', async () => {
  const llamadas = preparar();
  const formulario = await abrirFormulario();
  expect(await formulario.findByRole('option', { name: /G-05/ })).toBeVisible();
  expect(formulario.getByRole('option', { name: /A-01/ })).toBeVisible();
  expect(formulario.getByRole('option', { name: /A-02/ })).toBeVisible();
  expect(formulario.queryByRole('option', { name: /G-03/ })).toBeNull();
  fireEvent.change(formulario.getByLabelText(/Jaula destino/), { target: { value: 'g-1' } });
  fireEvent.click(formulario.getByRole('checkbox', { name: 'Caso infeccioso' }));
  expect(await formulario.findByRole('option', { name: /A-01/ })).toBeVisible();
  expect(formulario.queryByRole('option', { name: /G-05/ })).toBeNull();
  expect(formulario.getByLabelText(/Jaula destino/)).toHaveValue('');
  expect(
    llamadas
      .filter(({ path }) => path === rutaJaulas)
      .map(({ query }) => [query.get('soloDisponibles'), query.get('area')]),
  ).toEqual([
    ['true', null],
    ['true', 'AISLAMIENTO'],
  ]);
});

it('Caso infeccioso ya marcado mantiene la casilla deshabilitada y filtra aislamiento', async () => {
  const llamadas = preparar({ infeccioso: true });
  const formulario = await abrirFormulario();
  const casilla = await formulario.findByRole('checkbox', { name: 'Caso infeccioso' });
  expect(casilla).toBeChecked();
  expect(casilla).toBeDisabled();
  expect(await formulario.findByRole('option', { name: /A-01/ })).toBeVisible();
  expect(formulario.queryByRole('option', { name: /G-05/ })).toBeNull();
  expect(
    llamadas.filter(({ path }) => path === rutaJaulas).map(({ query }) => query.get('area')),
  ).toEqual(['AISLAMIENTO']);
});

it('Envía infeccioso false si la estancia no es infecciosa y se deja la casilla sin marcar', async () => {
  const llamadas = preparar();
  const formulario = await abrirFormulario();
  expect(await formulario.findByRole('checkbox', { name: 'Caso infeccioso' })).not.toBeChecked();
  await enviar(formulario, /G-05/);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(llamadas.find(({ path }) => path === rutaTraslado)).toMatchObject({
    method: 'POST',
    body: { jaulaId: 'g-1', infeccioso: false },
  });
});

it('Envía la versión del detalle, cierra el formulario y recarga el tablero al confirmar', async () => {
  const llamadas = preparar();
  const formulario = await abrirFormulario();
  fireEvent.click(await formulario.findByRole('checkbox', { name: 'Caso infeccioso' }));
  await enviar(formulario);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(llamadas.find(({ path }) => path === rutaTraslado)).toMatchObject({
    method: 'POST',
    headers: { 'X-Sede-Id': 's-1' },
    body: { jaulaId: 'a-1', motivo: 'Aislamiento preventivo', infeccioso: true, version: 7 },
  });
  expect(llamadas.filter(({ path }) => path === rutaTablero)).toHaveLength(2);
});

it.each([
  ['VERSION_EN_CONFLICTO', 'Otra persona modificó el recurso.'],
  ['JAULA_OCUPADA', 'La jaula tiene un paciente.'],
])('Muestra el mensaje de %s y recarga detalle, jaulas y tablero', async (codigo, mensaje) => {
  let intentos = 0;
  const llamadas = preparar({
    post: () =>
      ++intentos === 1 ? error(409, codigo, mensaje) : { status: 201, body: { tramoId: 't-2' } },
  });
  const formulario = await abrirFormulario();
  await enviar(formulario);
  expect(await formulario.findByText(mensaje)).toBeVisible();
  await waitFor(() => {
    expect(llamadas.filter(({ path }) => path === rutaDetalle)).toHaveLength(2);
    expect(llamadas.filter(({ path }) => path === rutaJaulas)).toHaveLength(2);
    expect(llamadas.filter(({ path }) => path === rutaTablero)).toHaveLength(2);
  });
  expect(await formulario.findByLabelText(/Jaula destino/)).toHaveValue('');
  await enviar(formulario);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(llamadas.filter(({ path }) => path === rutaTraslado).map(({ body }) => body)).toEqual([
    expect.objectContaining({ version: 7 }),
    expect.objectContaining({ version: 8 }),
  ]);
});
