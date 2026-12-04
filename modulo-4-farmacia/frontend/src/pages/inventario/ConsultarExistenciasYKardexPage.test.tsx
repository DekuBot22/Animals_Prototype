// Feature M4-004
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExistenciaApi, MovimientoDeKardexApi } from '../../api/existencias';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
import { cantidadConSigno, hoyEnZona } from './existencias-etiquetas';

const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: {
      items: [
        {
          sedeId: 's-1',
          nombre: 'Principal',
          ciudad: 'Santa Marta',
          direccion: 'Calle 1',
          telefono: null,
          activa: true,
        },
      ],
    },
  },
};

const lote = (extra: object) => ({
  loteId: 'l-1',
  codigoLote: 'AMX-A',
  fechaVencimiento: '2027-02-28',
  cantidadDisponible: '50.00',
  vencido: false,
  negativo: false,
  ...extra,
});
const amoxicilina: ExistenciaApi = {
  productoId: 'p-1',
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  unidad: 'TABLETA',
  stockMinimo: '50.00',
  existencia: '47.00',
  bajoMinimo: true,
  lotes: [
    lote({ loteId: 'l-neg', codigoLote: 'AMX-NEG', cantidadDisponible: '-3.00', negativo: true }),
    lote({}),
    lote({
      loteId: 'l-viejo',
      codigoLote: 'AMX-VIEJO',
      fechaVencimiento: '2026-12-03',
      cantidadDisponible: '9.00',
      vencido: true,
    }),
  ],
};
const gasas: ExistenciaApi = {
  productoId: 'p-2',
  codigo: 'GAS-01',
  nombre: 'Gasas estériles',
  unidad: 'UNIDAD',
  stockMinimo: '0.00',
  existencia: '100.50',
  bajoMinimo: false,
  lotes: [
    lote({
      loteId: 'l-sin',
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      cantidadDisponible: '100.50',
    }),
  ],
};
const pagina = (items: ExistenciaApi[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});
const movimientos: MovimientoDeKardexApi[] = [
  {
    movimientoId: 'm-1',
    ocurridoEn: '2026-12-02T10:00:00-05:00',
    tipo: 'ENTRADA',
    origenTipo: 'ENTRADA',
    origenId: 'e-1',
    referencia: 'Entrada FV-10234',
    loteId: 'l-1',
    codigoLote: 'AMX-A',
    cantidad: '100.00',
    saldoLote: '100.00',
    costoUnitario: '850.00',
    registradoPor: 'u-1',
  },
  {
    movimientoId: 'm-2',
    ocurridoEn: '2026-12-03T10:00:00-05:00',
    tipo: 'SALIDA_DISPENSACION',
    origenTipo: 'DISPENSACION',
    origenId: 'rx-1',
    referencia: 'RX-000045',
    loteId: 'l-1',
    codigoLote: 'AMX-A',
    cantidad: '-10.00',
    saldoLote: '90.00',
    costoUnitario: null,
    registradoPor: null,
  },
];
const abrir = () =>
  renderizarApp('/inventario', sesionDePrueba({ roles: ['AUX_FARMACIA'], sedes: ['s-1'] }));

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('pantalla «Existencias y kardex»', () => {
  it('lista productos con mínimo, existencia disponible y lotes; envía la sede activa; negativo señalado y vencidos aparte', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina, gasas]),
    });
    abrir();
    expect(screen.getByText('Cargando existencias…')).toBeInTheDocument();
    const t = await screen.findByRole('table', { name: 'Existencias de la sede' });
    const filas = within(t).getAllByRole('row');
    const amx = within(filas[1]);
    expect(amx.getByText(/AMX-250 · Amoxicilina 250 mg/)).toBeInTheDocument();
    expect(amx.getByText('Bajo el mínimo')).toBeInTheDocument();
    expect(amx.getByText('47')).toBeInTheDocument();
    // Vigentes en el orden recibido (FEFO) y el negativo señalado con la indicación de ajustar.
    const vigentes = amx.getByRole('list', { name: 'Lotes de Amoxicilina 250 mg' });
    expect(
      within(vigentes)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('AMX-NEG'), expect.stringContaining('AMX-A')]);
    expect(within(vigentes).getByText('−3')).toBeInTheDocument();
    expect(within(vigentes).getByText('Negativo: ajustar')).toBeInTheDocument();
    // El vencido va en su propia sección, señalado.
    const vencidos = amx.getByRole('list', { name: 'Lotes vencidos de Amoxicilina 250 mg' });
    expect(within(vencidos).getByText('AMX-VIEJO')).toBeInTheDocument();
    expect(within(vencidos).getByText('Vencido')).toBeInTheDocument();
    expect(amx.getByText('Vencidos (no suman)')).toBeInTheDocument();
    // El lote técnico se muestra como «Sin lote»; la cantidad usa coma decimal.
    expect(within(filas[2]).getByText('Sin lote')).toBeInTheDocument();
    expect(within(filas[2]).getAllByText('100,5').length).toBeGreaterThan(0);
    expect(llamadas.find((l) => l.path === '/api/existencias')!.headers['X-Sede-Id']).toBe('s-1');
  });

  it('vacío (con y sin filtros) y error legible con reintento', async () => {
    let n = 0;
    instalarFetch({
      ...base,
      'GET /api/existencias': () =>
        ++n === 1
          ? error(403, 'SEDE_NO_PERMITIDA', 'No tiene acceso a la sede seleccionada.')
          : pagina([]),
    });
    abrir();
    expect(await screen.findByText(/No tiene acceso a la sede seleccionada/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Todavía no hay productos en el catálogo')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Solo bajo el mínimo'));
    expect(await screen.findByText('Ningún producto coincide')).toBeInTheDocument();
  });

  it('filtra por texto, categoría y bajo el mínimo enviando los parámetros', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/existencias': pagina([amoxicilina]) });
    abrir();
    await screen.findByRole('table', { name: 'Existencias de la sede' });
    await userEvent.type(screen.getByLabelText('Buscar'), ' amox ');
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'MEDICAMENTO');
    await userEvent.click(screen.getByLabelText('Solo bajo el mínimo'));
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => {
      const u = llamadas.filter((l) => l.path === '/api/existencias').pop()!;
      expect([u.query.get('q'), u.query.get('categoria'), u.query.get('soloBajoMinimo')]).toEqual([
        'amox',
        'MEDICAMENTO',
        'true',
      ]);
    });
  });

  it('kardex: por defecto del primer día del mes a hoy en la zona de la clínica; muestra tipo, origen, cantidad con signo y saldo; filtra por lote y fechas', async () => {
    // Solo se simula la fecha: a las 23:30 del 4 de diciembre en Bogotá ya es 5 en UTC.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-05T04:30:00Z') });
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'GET /api/kardex': {
        status: 200,
        body: { items: movimientos, pagina: 1, tamanoPagina: 20, total: 2 },
      },
    });
    renderizarApp('/inventario', sesionDePrueba({ roles: ['AUX_FARMACIA'], usuarioId: 'u-1' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ver kardex de Amoxicilina 250 mg' }),
    );
    const d = await screen.findByRole('dialog');
    const t = await within(d).findByRole('table', { name: 'Movimientos del kardex' });
    const filas = within(t).getAllByRole('row');
    expect(within(filas[1]).getByText('02 dic 2026 · 10:00')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Entrada')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Entrada FV-10234')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Usted')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Salida por dispensación')).toBeInTheDocument();
    expect(within(filas[2]).getByText('RX-000045')).toBeInTheDocument();
    expect(within(filas[2]).getByText('−10')).toBeInTheDocument();
    expect(within(filas[2]).getByText('90')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Sistema')).toBeInTheDocument();
    const primera = llamadas.find((l) => l.path === '/api/kardex')!;
    expect(primera.headers['X-Sede-Id']).toBe('s-1');
    expect(primera.query.get('productoId')).toBe('p-1');
    expect([primera.query.get('desde'), primera.query.get('hasta')]).toEqual([
      '2026-12-01',
      '2026-12-04',
    ]);

    await userEvent.selectOptions(within(d).getByLabelText('Lote'), 'l-1');
    const desde = within(d).getByLabelText('Desde');
    await userEvent.clear(desde);
    await userEvent.type(desde, '2026-11-01');
    await userEvent.click(within(d).getByRole('button', { name: 'Consultar' }));
    await waitFor(() => {
      const u = llamadas.filter((l) => l.path === '/api/kardex').pop()!;
      expect([u.query.get('desde'), u.query.get('loteId')]).toEqual(['2026-11-01', 'l-1']);
    });
  });

  it('kardex: error del servidor legible (rango de más de un año) y sin movimientos', async () => {
    let n = 0;
    instalarFetch({
      ...base,
      'GET /api/existencias': pagina([gasas]),
      'GET /api/kardex': () =>
        ++n === 1
          ? error(
              400,
              'DATOS_INVALIDOS',
              'Uno o más datos no cumplen las reglas; revise los campos marcados.',
            )
          : { status: 200, body: { items: [], pagina: 1, tamanoPagina: 20, total: 0 } },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ver kardex de Gasas estériles' }),
    );
    const d = await screen.findByRole('dialog');
    expect(await within(d).findByText(/Uno o más datos no cumplen las reglas/)).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: /reintentar/i }));
    expect(await within(d).findByText('Sin movimientos en ese rango')).toBeInTheDocument();
  });

  it('el menú ofrece «Existencias y kardex» a AUX_FARMACIA y la ruta está protegida por rol', async () => {
    instalarFetch({ ...base, 'GET /api/existencias': pagina([]) });
    abrir();
    expect(await screen.findByRole('link', { name: 'Existencias y kardex' })).toHaveAttribute(
      'href',
      '/inventario',
    );
  });

  it('un veterinario no ve la pantalla', async () => {
    instalarFetch({ ...base });
    renderizarApp('/inventario', sesionDePrueba({ roles: ['VETERINARIO'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
  });
});

describe('presentación', () => {
  it('cantidades con signo y formato colombiano; hoy en la zona de la clínica', () => {
    expect(cantidadConSigno('-3.00')).toBe('−3');
    expect(cantidadConSigno('1250.50')).toBe('1.250,5');
    expect(hoyEnZona('America/Bogota', new Date('2026-12-05T04:30:00Z'))).toBe('2026-12-04');
    expect(hoyEnZona('Asia/Shanghai', new Date('2026-12-05T04:30:00Z'))).toBe('2026-12-05');
  });
});
