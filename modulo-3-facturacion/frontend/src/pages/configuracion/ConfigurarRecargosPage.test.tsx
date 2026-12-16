// Feature M3-002
// Feature M3-003
import { fireEvent, screen, within, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { conOffsetLocal } from '../../lib/hora-recargo';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const ruta = '/configuracion/recargos';
const noche = {
  tipo: 'NOCTURNO',
  horaInicio: '19:00',
  horaFin: '07:00',
  porcentaje: '30.00',
  activa: true,
  categoriasServicio: ['URGENCIA'],
  version: 1,
};
const rutas = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
  'GET /admin/recargos': { status: 200, body: { items: [noche] } },
};
beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

it('Carga, vacío y creación del festivo sin horas ni versión', async () => {
  const llamadas = instalarFetch({
    ...rutas,
    'GET /admin/recargos': { status: 200, body: { items: [] } },
    'PUT /admin/recargos/FESTIVO': ({ body }) => ({
      status: 200,
      body: { ...body, tipo: 'FESTIVO', version: 1 },
    }),
  });
  renderizarApp(ruta, sesionDePrueba());
  expect(screen.getByText('Cargando…')).toBeInTheDocument();
  expect(await screen.findByText('Aún no hay recargos configurados')).toBeInTheDocument();
  const bloque = within(screen.getByRole('region', { name: 'Recargo festivo' }));
  fireEvent.change(bloque.getByLabelText(/^Porcentaje/), { target: { value: '25' } });
  fireEvent.click(bloque.getByLabelText('Regla activa'));
  fireEvent.click(bloque.getByLabelText('Incluir domingos'));
  fireEvent.click(bloque.getByLabelText('Urgencia'));
  fireEvent.click(bloque.getByRole('button', { name: 'Guardar recargo festivo' }));
  expect(await bloque.findByText('Recargo festivo guardado.')).toBeInTheDocument();
  expect(llamadas.find((p) => p.method === 'PUT')?.body).toEqual({
    incluyeDomingos: true,
    porcentaje: '25',
    activa: true,
    categoriasServicio: ['URGENCIA'],
  });
  expect(screen.queryByText('Aún no hay recargos configurados')).not.toBeInTheDocument();
});
it('Conflicto de versión recarga y usa la nueva versión al desactivar', async () => {
  let version = 1;
  const llamadas = instalarFetch({
    ...rutas,
    'GET /admin/recargos': () => ({
      status: 200,
      body: { items: [{ ...noche, version, porcentaje: version === 1 ? '30.00' : '35.00' }] },
    }),
    'PUT /admin/recargos/NOCTURNO': ({ body }) => {
      if (version === 1) {
        version++;
        return error(409, 'VERSION_EN_CONFLICTO', 'Otra persona modificó la regla.');
      }
      return { status: 200, body: { ...body, tipo: 'NOCTURNO', version: 3 } };
    },
  });
  renderizarApp(ruta, sesionDePrueba());
  const bloque = within(await screen.findByRole('region', { name: 'Recargo nocturno' }));
  fireEvent.click(bloque.getByRole('button'));
  expect(await screen.findByText('Otra persona modificó la regla.')).toBeInTheDocument();
  expect(await screen.findByDisplayValue('35.00')).toBeInTheDocument();
  fireEvent.click(bloque.getByLabelText('Regla activa'));
  fireEvent.click(bloque.getByRole('button'));
  await waitFor(() =>
    expect(llamadas.filter((p) => p.method === 'PUT').map((p) => p.body.version)).toEqual([1, 2]),
  );
  expect(llamadas.filter((p) => p.method === 'PUT')[1].body).toEqual({
    activa: false,
    porcentaje: '35.00',
    horaInicio: '19:00',
    horaFin: '07:00',
    categoriasServicio: ['URGENCIA'],
    version: 2,
  });
});
it('DATOS_INVALIDOS marca el campo indicado y conserva la edición', async () => {
  instalarFetch({
    ...rutas,
    'PUT /admin/recargos/NOCTURNO': error(400, 'DATOS_INVALIDOS', 'Revise los campos.', [
      { campo: 'horaInicio', problema: 'Revise la hora inicial.' },
      { campo: 'categoriasServicio', problema: 'Revise las categorías.' },
    ]),
  });
  renderizarApp(ruta, sesionDePrueba());
  const inicio = await screen.findByLabelText(/^Hora de inicio/);
  fireEvent.change(inicio, { target: { value: '20:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar recargo nocturno' }));
  expect(await screen.findByText('Revise la hora inicial.')).toBeInTheDocument();
  expect(inicio).toHaveAttribute('aria-invalid', 'true');
  expect(inicio).toHaveValue('20:00');
  const bloque = within(screen.getByRole('region', { name: 'Recargo nocturno' }));
  const grupo = bloque.getByRole('group', { name: 'Categorías de servicio' });
  expect(grupo).toHaveAttribute('aria-invalid', 'true');
  expect(grupo).toHaveAccessibleDescription('Revise las categorías.');
});
it('Simulación usa la hora de la clínica y distingue cero activo de ausencia de recargo', async () => {
  const llamadas = instalarFetch({
    ...rutas,
    'GET /admin/recargos/simulacion': ({ query }) => ({
      status: 200,
      body: {
        tipo: query.get('categoriaServicio') === 'CONSULTA' ? 'NOCTURNO' : null,
        porcentaje: '0.00',
      },
    }),
  });
  renderizarApp(ruta, sesionDePrueba({ zonaHoraria: 'America/Bogota' }));
  fireEvent.change(await screen.findByLabelText(/^Fecha y hora/), {
    target: { value: '2026-12-22T06:30' },
  });
  const boton = screen.getByRole('button', { name: 'Simular' });
  fireEvent.click(boton);
  expect(await screen.findByText('Recargo nocturno del 0.00 %')).toBeInTheDocument();
  expect(llamadas.find((p) => p.path.endsWith('/simulacion'))?.query.get('fechaHora')).toBe(
    '2026-12-22T06:30:00-05:00',
  );
  fireEvent.change(screen.getByLabelText(/^Categoría de servicio/), { target: { value: 'OTRO' } });
  fireEvent.click(boton);
  expect(await screen.findByText('Sin recargo')).toBeInTheDocument();
  expect(llamadas.every((p) => p.method === 'GET')).toBe(true);
});
it('Detecta el salto de hora y elige el primer instante de una hora repetida', () => {
  expect(conOffsetLocal('2026-03-08T02:30', 'America/New_York')).toBeNull();
  expect(conOffsetLocal('2026-07-11T10:00', 'America/New_York')).toBe('2026-07-11T10:00:00-04:00');
  expect(conOffsetLocal('2026-11-01T01:30', 'America/New_York')).toBe('2026-11-01T01:30:00-04:00');
  expect(conOffsetLocal('1889-12-31T23:03', 'America/Bogota')).toBe('1890-01-01T03:59:16.000Z');
});
it('Muestra los detalles de validación del simulador junto al campo', async () => {
  instalarFetch({
    ...rutas,
    'GET /admin/recargos/simulacion': error(400, 'DATOS_INVALIDOS', 'Revise los campos.', [
      { campo: 'fechaHora', problema: 'Revise la fecha de inicio.' },
    ]),
  });
  renderizarApp(ruta, sesionDePrueba());
  const fecha = await screen.findByLabelText(/^Fecha y hora/);
  fireEvent.change(fecha, { target: { value: '2026-12-22T06:30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Simular' }));
  expect(await screen.findByText('Revise la fecha de inicio.')).toBeInTheDocument();
  expect(fecha).toHaveAttribute('aria-invalid', 'true');
  expect(fecha).toHaveValue('2026-12-22T06:30');
});
it('Muestra el error de carga y permite reintentar', async () => {
  let intentos = 0;
  instalarFetch({
    ...rutas,
    'GET /admin/recargos': () =>
      ++intentos === 1
        ? error(424, 'NO_DISPONIBLE', 'Intente de nuevo.')
        : rutas['GET /admin/recargos'],
  });
  renderizarApp(ruta, sesionDePrueba());
  expect(await screen.findByText('Intente de nuevo.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByDisplayValue('30.00')).toBeInTheDocument();
});
it('Un recepcionista no tiene enlace ni acceso directo', async () => {
  const llamadas = instalarFetch(rutas);
  renderizarApp(ruta, sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
  expect(await screen.findByText('Sin pantallas en Facturación')).toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Recargos nocturno y festivo' }),
  ).not.toBeInTheDocument();
  expect(llamadas.some((p) => p.path === '/admin/recargos')).toBe(false);
});
