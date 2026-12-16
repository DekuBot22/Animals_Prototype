// Feature M3-011
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';
const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas' } },
  'GET /api/sedes': { status: 200, body: { items: [{ sedeId: 's-1', nombre: 'Centro' }] } },
};
const cero = { pagos: '0.00', devoluciones: '0.00', neto: '0.00' };
const turno = {
  sesionCajaId: 'c1',
  cajeroId: 'u-2',
  cajeroNombre: 'Ana Pérez',
  sedeId: 's-1',
  baseInicial: '100000.00',
  abiertaEn: '2027-01-01T04:30:00Z',
  estado: 'CERRADA',
  cerradaEn: '2027-01-01T05:00:00Z',
  efectivoEsperado: '350000.00',
  efectivoContado: '345000.00',
  diferencia: '-5000.00',
  observaciones: 'Faltante',
  totalesPorMedio: {
    EFECTIVO: { pagos: '250000.00', devoluciones: '0.00', neto: '250000.00' },
    TARJETA_DEBITO: cero,
    TARJETA_CREDITO: cero,
    TRANSFERENCIA: cero,
  },
};
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});
it('Arqueos muestra el nombre de sede y el detalle por medio, filtra por semana, cajero y sede sin cabecera de sede', async () => {
  const llamadas = instalarFetch({
    ...base,
    'GET /api/cajas/sesiones': {
      status: 200,
      body: {
        items: [
          turno,
          {
            ...turno,
            sesionCajaId: 'c2',
            estado: 'ABIERTA',
            cerradaEn: null,
            efectivoContado: null,
            efectivoEsperado: null,
            diferencia: null,
            totalesPorMedio: null,
            observaciones: null,
          },
        ],
        total: 2,
        pagina: 1,
        tamanoPagina: 20,
      },
    },
  });
  renderizarApp('/caja/arqueos', sesionDePrueba());
  const tabla = within(await screen.findByRole('table', { name: 'Sesiones de caja' }));
  expect(tabla.getAllByText('Ana Pérez')).toHaveLength(2);
  expect(await tabla.findAllByText('Centro')).toHaveLength(2);
  expect(tabla.getByText('−$ 5.000,00')).toBeInTheDocument();
  expect(tabla.getByText('Abierta')).toBeInTheDocument();
  expect(tabla.getByText('Faltante')).toBeInTheDocument();
  fireEvent.click(tabla.getByText('Ver por medio'));
  expect(tabla.getByText('Transferencia')).toBeInTheDocument();
  for (const [campo, value] of [
    ['Desde', '2026-12-25'],
    ['Hasta', '2026-12-31'],
    ['Sede', 's-1'],
    ['Cajero', 'u-2'],
  ]) {
    fireEvent.change(screen.getByLabelText(campo), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Buscar arqueos' }));
  await waitFor(() => {
    const p = llamadas.filter((p) => p.path === '/api/cajas/sesiones').at(-1);
    expect(Object.fromEntries(p!.query)).toEqual({
      desde: '2026-12-25',
      hasta: '2026-12-31',
      sedeId: 's-1',
      cajeroId: 'u-2',
      pagina: '1',
    });
    expect(p!.headers['X-Sede-Id']).toBeUndefined();
  });
});
it('Informa que no hay sesiones', async () => {
  instalarFetch({
    ...base,
    'GET /api/cajas/sesiones': {
      status: 200,
      body: { items: [], total: 0, pagina: 1, tamanoPagina: 20 },
    },
  });
  renderizarApp('/caja/arqueos', sesionDePrueba());
  expect(await screen.findByText('No hay sesiones para estos filtros')).toBeInTheDocument();
});
