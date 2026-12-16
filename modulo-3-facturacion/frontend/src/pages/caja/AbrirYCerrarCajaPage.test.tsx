// Feature M3-011
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const ruta = '/api/cajas/sesiones';
const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas' } },
  'GET /api/sedes': {
    status: 200,
    body: {
      items: [
        { sedeId: 's-1', nombre: 'Centro' },
        { sedeId: 's-2', nombre: 'Norte' },
      ],
    },
  },
};
const cero = { pagos: '0.00', devoluciones: '0.00', neto: '0.00' };
const totalesPorMedio = {
  EFECTIVO: { pagos: '250000.00', devoluciones: '0.00', neto: '250000.00' },
  TARJETA_DEBITO: cero,
  TARJETA_CREDITO: cero,
  TRANSFERENCIA: cero,
};
const caja = {
  sesionCajaId: 'c1',
  cajeroNombre: 'Ana Pérez',
  sedeId: 's-1',
  baseInicial: '100000.00',
  abiertaEn: '2027-01-01T04:30:00Z',
  deDiasAnteriores: true,
  estado: 'ABIERTA',
  version: 1,
  efectivoEsperado: '350000.00',
  totalesPorMedio,
  pagos: [{ pagoId: 'p1', medio: 'EFECTIVO', valor: '250000.00', tipo: 'PAGO' }],
};
const sinCaja = error(409, 'CAJA_NO_ABIERTA', 'El usuario no tiene una caja abierta en la sede.');
const entrar = () =>
  renderizarApp('/caja', sesionDePrueba({ roles: ['CAJERO'], sedes: ['s-1', 's-2'] }));
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it('Sin sede muestra un aviso y bloquea la apertura', async () => {
  const llamadas = instalarFetch({
    ...base,
    'GET /api/sedes': { status: 200, body: { items: [] } },
    'GET /api/cajas/sesiones/actual': sinCaja,
  });
  entrar();
  await screen.findByText('Seleccione una sede para abrir la caja.');
  fireEvent.change(screen.getByLabelText(/^Base inicial/), { target: { value: '0' } });
  expect(screen.getByRole('button', { name: 'Abrir caja' })).toBeDisabled();
  expect(llamadas.some((p) => p.method === 'POST')).toBe(false);
});

it('Abre en la sede elegida, muestra pagos y aviso de días anteriores y cierra sin sede con el arqueo', async () => {
  let abierta = false;
  const llamadas = instalarFetch({
    ...base,
    'GET /api/cajas/sesiones/actual': () =>
      abierta ? { status: 200, body: { ...caja, sedeId: 's-2' } } : sinCaja,
    'POST /api/cajas/sesiones': () => {
      abierta = true;
      return { status: 201, body: { sesionCajaId: 'c1', abiertaEn: caja.abiertaEn } };
    },
    'POST /api/cajas/sesiones/c1/cierre': {
      status: 200,
      body: {
        efectivoContado: '345000.00',
        efectivoEsperado: '350000.00',
        diferencia: '-5000.00',
        totalesPorMedio,
      },
    },
  });
  entrar();
  fireEvent.change(await screen.findByRole('combobox', { name: /Sede activa/ }), {
    target: { value: 's-2' },
  });
  fireEvent.change(await screen.findByLabelText(/^Base inicial/), { target: { value: '100000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Abrir caja' }));
  await screen.findByText('Esta caja está abierta desde un día anterior.');
  expect(llamadas.find((p) => p.path === ruta)).toMatchObject({
    headers: { 'X-Sede-Id': 's-2' },
    body: { baseInicial: '100000' },
  });
  expect(screen.getByText('31 dic 2026 · 23:30')).toBeInTheDocument();
  expect(screen.getByText('Pago')).toBeInTheDocument();
  expect(screen.getByText('$ 350.000,00')).toBeInTheDocument();
  expect(screen.getByText('Tarjeta crédito')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^Efectivo contado/), { target: { value: '345000' } });
  fireEvent.change(screen.getByLabelText('Observaciones'), { target: { value: ' Faltante ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar caja' }));
  await screen.findByText('Resultado del arqueo');
  expect(screen.getByText('−$ 5.000,00')).toBeInTheDocument();
  const cierre = llamadas.find((p) => p.path.endsWith('/cierre'));
  expect(cierre?.body).toEqual({
    version: 1,
    efectivoContado: '345000',
    observaciones: 'Faltante',
  });
  expect(cierre?.headers['X-Sede-Id']).toBeUndefined();
});
it('VERSION_EN_CONFLICTO vuelve a consultar y muestra el nuevo esperado negativo', async () => {
  let consultas = 0;
  instalarFetch({
    ...base,
    'GET /api/cajas/sesiones/actual': () => ({
      status: 200,
      body: ++consultas === 1 ? caja : { ...caja, version: 2, efectivoEsperado: '-10.00' },
    }),
    'POST /api/cajas/sesiones/c1/cierre': error(409, 'VERSION_EN_CONFLICTO', 'La caja cambió.'),
  });
  entrar();
  fireEvent.change(await screen.findByLabelText(/^Efectivo contado/), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar caja' }));
  expect(await screen.findByText('−$ 10,00')).toBeInTheDocument();
  expect(screen.getByText('La caja cambió.')).toBeInTheDocument();
  expect(consultas).toBe(2);
});
it('conserva el contado y las observaciones al reintentar con la versión nueva', async () => {
  let version = 0;
  const llamadas = instalarFetch({
    ...base,
    'GET /api/cajas/sesiones/actual': () => ({
      status: 200,
      body: {
        ...caja,
        version: ++version,
        efectivoEsperado: version === 1 ? '350000.00' : '-10.00',
      },
    }),
    'POST /api/cajas/sesiones/c1/cierre': error(409, 'VERSION_EN_CONFLICTO', 'La caja cambió.'),
  });
  entrar();
  fireEvent.change(await screen.findByLabelText(/^Efectivo contado/), { target: { value: '120' } });
  fireEvent.change(screen.getByLabelText('Observaciones'), { target: { value: 'Revisar' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar caja' }));
  await screen.findByText('−$ 10,00');
  expect(screen.getByLabelText(/^Efectivo contado/)).toHaveValue('120');
  expect(screen.getByLabelText('Observaciones')).toHaveValue('Revisar');
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar caja' }));
  await waitFor(() =>
    expect(llamadas.filter((p) => p.path.endsWith('/cierre'))[1]?.body).toEqual({
      version: 2,
      efectivoContado: '120',
      observaciones: 'Revisar',
    }),
  );
});
it('Muestra el error de carga y permite reintentar', async () => {
  let fallo = true;
  instalarFetch({
    ...base,
    'GET /api/cajas/sesiones/actual': () =>
      fallo ? error(422, 'ERROR_INESPERADO', 'No se pudo consultar la caja.') : sinCaja,
  });
  entrar();
  await screen.findByText('No se pudo consultar la caja.');
  fallo = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(screen.getByText('Apertura de caja')).toBeInTheDocument());
});
