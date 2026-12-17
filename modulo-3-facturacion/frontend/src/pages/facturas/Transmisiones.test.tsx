// Feature M3-013
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const cufe =
  '8bb918b19ba22a694f1da11c643b5e9de39adf60311cf179179e9b33381030bcd4c3c3f156c506ed5908f9276f5bd9b4';
const cajero = () => sesionDePrueba({ roles: ['CAJERO'], sedes: ['s-1'] });
const admin = () => sesionDePrueba({ roles: ['ADMIN_CLINICA'], sedes: ['s-1'] });
const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: { items: [{ sedeId: 's-1', nombre: 'Centro', activa: true }] },
  },
};
const factura = (extra: object) => ({
  facturaId: 'f-1',
  numero: 'FE-1',
  sedeId: 's-1',
  emitidaEn: '2027-01-01T04:30:00Z',
  emisor: {
    razonSocial: 'Patitas SAS',
    nit: '800197268',
    digitoVerificacion: '4',
    direccion: 'Calle 1 # 2-30',
    ciudad: 'Bogotá',
    telefono: '6015550100',
    email: 'facturacion@patitas.example',
  },
  adquiriente: {
    tipo: 'TUTOR',
    tutorId: 't-1',
    nombre: 'Ana Gómez',
    tipoDocumento: 'CC',
    numeroDocumento: '0010823',
    email: 'ana@example.test',
    direccion: null,
    ciudad: null,
  },
  lineas: [],
  subtotal: '78000.00',
  totalRecargos: '0.00',
  totalImpuestos: '14820.00',
  total: '92820.00',
  estado: 'EMITIDA',
  estadoPago: 'PAGADA',
  saldo: '0.00',
  cufe: null,
  estadoDian: 'NO_APLICA',
  pagos: [],
  version: 1,
  ...extra,
});
const resumen = {
  facturaId: 'f-1',
  numero: 'FE-1',
  emitidaEn: '2027-01-01T04:30:00Z',
  adquirienteNombre: 'Ana Gómez',
  adquirienteNumeroDocumento: '0010823',
  total: '92820.00',
  saldo: '0.00',
  estado: 'EMITIDA',
  estadoPago: 'PAGADA',
  estadoDian: 'ACEPTADA',
};
const transmision = (id: string, numero: string, estado: string, extra: object = {}) => ({
  transmisionId: id,
  tipoDocumento: 'FACTURA',
  documentoId: 'f-' + id,
  numero,
  estado,
  intentos: 0,
  proximoIntentoEn: null,
  mensajes: [],
  creadaEn: '2027-01-01T15:00:00-05:00',
  aceptadaEn: null,
  ...extra,
});
const pagina = (items: unknown[], total = items.length) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total },
});

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

async function abrirFactura() {
  fireEvent.click(await screen.findByRole('tab', { name: 'Facturas emitidas' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir la factura FE-1' }));
}

it('La factura aceptada muestra estado, CUFE, reintentos y mensajes de la transmisión', async () => {
  instalarFetch({
    ...base,
    'GET /api/facturas': pagina([resumen]),
    'GET /api/facturas/f-1': {
      status: 200,
      body: factura({ cufe, estadoDian: 'ACEPTADA' }),
    },
    'GET /api/facturas/f-1/transmision': {
      status: 200,
      body: {
        estado: 'ACEPTADA',
        cufe,
        intentos: 2,
        proximoIntentoEn: null,
        mensajes: ['Documento aceptado'],
      },
    },
  });
  renderizarApp('/caja/cuentas', cajero());
  await abrirFactura();
  const bloque = within(await screen.findByRole('region', { name: 'Transmisión electrónica' }));
  expect(bloque.getByText('Aceptada')).toBeInTheDocument();
  expect(bloque.getByText(cufe)).toBeInTheDocument();
  expect(bloque.getByText('2')).toBeInTheDocument();
  expect(bloque.getByText('Documento aceptado')).toBeInTheDocument();
});

it('Con estado NO_APLICA no aparece la transmisión ni se consulta', async () => {
  const llamadas = instalarFetch({
    ...base,
    'GET /api/facturas': pagina([{ ...resumen, estadoDian: 'NO_APLICA' }]),
    'GET /api/facturas/f-1': { status: 200, body: factura({}) },
  });
  renderizarApp('/caja/cuentas', cajero());
  await abrirFactura();
  await screen.findByText('Estado de pago: Pagada');
  expect(screen.queryByRole('region', { name: 'Transmisión electrónica' })).toBeNull();
  expect(llamadas.some((p) => p.path.endsWith('/transmision'))).toBe(false);
});

it('La hoja muestra siempre el estado DIAN: «No aplica» sin facturación electrónica y sin CUFE', async () => {
  instalarFetch({
    ...base,
    'GET /api/facturas': pagina([{ ...resumen, estadoDian: 'NO_APLICA' }]),
    'GET /api/facturas/f-1': { status: 200, body: factura({}) },
  });
  renderizarApp('/caja/cuentas', cajero());
  await abrirFactura();
  expect(await screen.findByText('Estado DIAN: No aplica')).toBeInTheDocument();
  expect(screen.queryByText(/CUFE:/)).toBeNull();
  expect(screen.queryByText(/NO_APLICA/)).toBeNull();
});

it('La hoja de una factura aceptada muestra «Estado DIAN: Aceptada» y el CUFE', async () => {
  instalarFetch({
    ...base,
    'GET /api/facturas': pagina([resumen]),
    'GET /api/facturas/f-1': { status: 200, body: factura({ cufe, estadoDian: 'ACEPTADA' }) },
    'GET /api/facturas/f-1/transmision': {
      status: 200,
      body: { estado: 'ACEPTADA', cufe, intentos: 0, proximoIntentoEn: null, mensajes: [] },
    },
  });
  renderizarApp('/caja/cuentas', cajero());
  await abrirFactura();
  expect(await screen.findByText('Estado DIAN: Aceptada')).toBeInTheDocument();
  expect(screen.getByText('CUFE: ' + cufe)).toBeInTheDocument();
});

it('Los mensajes repetidos de una transmisión se muestran todos, sin claves duplicadas', async () => {
  const consola = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  instalarFetch({
    ...base,
    'GET /api/facturas': pagina([resumen]),
    'GET /api/facturas/f-1': { status: 200, body: factura({ cufe, estadoDian: 'PENDIENTE' }) },
    'GET /api/facturas/f-1/transmision': {
      status: 200,
      body: {
        estado: 'PENDIENTE',
        cufe,
        intentos: 2,
        proximoIntentoEn: null,
        mensajes: ['Error del proveedor.', 'Error del proveedor.'],
      },
    },
  });
  renderizarApp('/caja/cuentas', cajero());
  await abrirFactura();
  const bloque = within(await screen.findByRole('region', { name: 'Transmisión electrónica' }));
  expect(bloque.getAllByText('Error del proveedor.')).toHaveLength(2);
  expect(consola.mock.calls.flat().join(' ')).not.toContain('same key');
});

it('El panel lista las transmisiones, filtra y pagina sin cabecera de sede', async () => {
  const llamadas = instalarFetch({
    ...base,
    'GET /api/transmisiones': pagina([
      transmision('t-1', 'FE-1', 'ACEPTADA', { aceptadaEn: '2027-01-01T15:01:00-05:00' }),
      transmision('t-2', 'FE-2', 'PENDIENTE', {
        intentos: 1,
        proximoIntentoEn: '2027-01-01T15:03:00-05:00',
        mensajes: ['El proveedor de facturación electrónica no respondió.'],
      }),
    ]),
  });
  renderizarApp('/caja/transmisiones', admin());
  const lista = within(await screen.findByRole('table', { name: 'Transmisiones' }));
  expect(lista.getByText('Factura FE-1')).toBeInTheDocument();
  expect(lista.getByText('Pendiente')).toBeInTheDocument();
  expect(
    lista.getByText('El proveedor de facturación electrónica no respondió.'),
  ).toBeInTheDocument();
  expect(lista.queryByRole('button', { name: /Reintentar/ })).toBeNull();
  for (const [campo, value] of [
    ['Estado', 'FALLIDA'],
    ['Desde', '2026-12-25'],
    ['Hasta', '2026-12-31'],
  ]) {
    fireEvent.change(screen.getByLabelText(campo), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Buscar transmisiones' }));
  await waitFor(() => {
    const p = llamadas.filter((p) => p.path === '/api/transmisiones').at(-1);
    expect(Object.fromEntries(p!.query)).toEqual({
      estado: 'FALLIDA',
      desde: '2026-12-25',
      hasta: '2026-12-31',
      pagina: '1',
    });
    expect(p!.headers['X-Sede-Id']).toBeUndefined();
  });
});

it('Reintentar una fallida la devuelve a pendiente y recarga la lista', async () => {
  let reintentada = false;
  const llamadas = instalarFetch({
    ...base,
    'GET /api/transmisiones': () =>
      pagina([transmision('t-9', 'FE-9', reintentada ? 'PENDIENTE' : 'FALLIDA', { intentos: 5 })]),
    'POST /api/transmisiones/t-9/reintentar': () => {
      reintentada = true;
      return { status: 202 };
    },
  });
  renderizarApp('/caja/transmisiones', admin());
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar la transmisión de FE-9' }));
  expect(await screen.findByText('La transmisión de FE-9 volvió a pendiente.')).toBeInTheDocument();
  await waitFor(() =>
    expect(
      within(screen.getByRole('table', { name: 'Transmisiones' })).getByText('Pendiente'),
    ).toBeInTheDocument(),
  );
  expect(screen.queryByRole('button', { name: /Reintentar la transmisión/ })).toBeNull();
  expect(llamadas.filter((p) => p.path === '/api/transmisiones')).toHaveLength(2);
});

it('Un doble clic en Reintentar manda una sola petición y deshabilita el botón mientras dura', async () => {
  const llamadas = instalarFetch({
    ...base,
    'GET /api/transmisiones': pagina([transmision('t-9', 'FE-9', 'FALLIDA', { intentos: 5 })]),
    'POST /api/transmisiones/t-9/reintentar': { status: 202 },
  });
  renderizarApp('/caja/transmisiones', admin());
  const boton = await screen.findByRole('button', { name: 'Reintentar la transmisión de FE-9' });
  fireEvent.click(boton);
  expect(boton).toBeDisabled();
  fireEvent.click(boton);
  expect(await screen.findByText('La transmisión de FE-9 volvió a pendiente.')).toBeInTheDocument();
  expect(llamadas.filter((p) => p.method === 'POST')).toHaveLength(1);
});

it('El error 409 al reintentar se muestra con el mensaje del servicio', async () => {
  instalarFetch({
    ...base,
    'GET /api/transmisiones': pagina([transmision('t-9', 'FE-9', 'FALLIDA', { intentos: 5 })]),
    'POST /api/transmisiones/t-9/reintentar': error(
      409,
      'TRANSMISION_NO_PERMITIDA',
      'El documento no tiene una transmisión fallida que reintentar.',
    ),
  });
  renderizarApp('/caja/transmisiones', admin());
  fireEvent.click(await screen.findByRole('button', { name: 'Reintentar la transmisión de FE-9' }));
  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent('El documento no tiene una transmisión fallida que reintentar.');
});

it('El panel de transmisiones es solo del administrador', async () => {
  const llamadas = instalarFetch(base);
  renderizarApp('/caja/transmisiones', cajero());
  await screen.findByRole('link', { name: 'Mi caja' });
  expect(screen.queryByRole('link', { name: 'Transmisiones' })).toBeNull();
  expect(llamadas.some((p) => p.path === '/api/transmisiones')).toBe(false);
});

it('El menú del administrador incluye Transmisiones', async () => {
  instalarFetch({ ...base, 'GET /api/transmisiones': pagina([]) });
  renderizarApp('/caja/transmisiones', admin());
  expect(await screen.findByRole('link', { name: 'Transmisiones' })).toHaveAttribute(
    'href',
    '/caja/transmisiones',
  );
  expect(await screen.findByText('No hay transmisiones con esos filtros')).toBeInTheDocument();
});
