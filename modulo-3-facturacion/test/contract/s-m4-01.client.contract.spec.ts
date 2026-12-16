// Feature M3-007
// Feature M3-008
import { HttpService } from '@nestjs/axios';
import {
  fabricaFarmacia,
  FarmaciaHttpClient,
} from '../../src/infrastructure/adapters/out/http/farmacia-http.client';
import {
  autorizacion,
  conSede,
  contexto,
  correlacionId,
  errorApi,
  iniciarProveedor,
} from '../support/consulta-http';
import { alimento, pagina } from '../support/farmacia';
import { SEDE_1 } from '../support/tokens';

const ruta = '/api/productos/' + alimento.productoId;
const noExiste = errorApi('PRODUCTO_NO_ENCONTRADO', ruta);
const caido = {
  http: 424,
  codigo: 'FARMACIA_NO_DISPONIBLE',
  message: 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.',
};
let m4: Awaited<ReturnType<typeof iniciarProveedor>>;
let fabrica: ReturnType<typeof fabricaFarmacia>;
let cliente: FarmaciaHttpClient;
beforeAll(async () => {
  m4 = await iniciarProveedor('FARMACIA');
});
afterAll(async () => {
  await m4.cerrar();
});
beforeEach(() => {
  m4.llamadas.length = 0;
  fabrica = fabricaFarmacia(contexto, m4.entorno);
  cliente = new FarmaciaHttpClient(fabrica.para('FARMACIA'));
});
afterEach(() => {
  jest.restoreAllMocks();
  fabrica.onModuleDestroy();
  jest.useRealTimers();
});
const buscar = (soloConExistencia?: boolean) =>
  conSede(() => cliente.buscarProductos({ q: 'alimento', soloConExistencia }));
const obtener = () => conSede(() => cliente.obtenerProducto(alimento.productoId));

it('Búsqueda', async () => {
  m4.responder(200, {
    ...pagina,
    extra: 1,
    items: pagina.items.map((p) => ({ ...p, interno: 'oculto' })),
  });
  await expect(buscar()).resolves.toEqual(pagina);
  expect(m4.llamadas[0].url.pathname).toBe('/api/productos');
  expect(Object.fromEntries(m4.llamadas[0].url.searchParams)).toEqual({ q: 'alimento' });
});
it('reenvía X-Sede-Id, identidad y correlación en ambas rutas', async () => {
  m4.responder(200, pagina);
  await buscar(false);
  await buscar(true);
  m4.responder(200, {
    ...alimento,
    interno: 'oculto',
    lotes: alimento.lotes.map((l) => ({ ...l, extra: 1 })),
  });
  await expect(obtener()).resolves.toEqual(alimento);
  expect(m4.llamadas.map((l) => l.url.pathname + l.url.search)).toEqual([
    '/api/productos?q=alimento&soloConExistencia=false',
    '/api/productos?q=alimento&soloConExistencia=true',
    ruta,
  ]);
  for (const llamada of m4.llamadas) {
    expect(llamada.metodo).toBe('GET');
    expect(llamada.cabeceras).toMatchObject({
      authorization: autorizacion,
      'x-modulo-cliente': 'FACTURACION',
      'x-correlacion-id': correlacionId,
      'x-sede-id': SEDE_1,
    });
  }
});
it('unidad en blanco se traduce a 424', async () => {
  m4.responder(200, { ...alimento, unidad: '   ' });
  await expect(obtener()).rejects.toMatchObject(caido);
});
it('No existe', async () => {
  m4.responder(404, noExiste);
  await expect(obtener()).rejects.toMatchObject({
    http: 404,
    codigo: noExiste.codigoError,
    message: 'El producto no existe en Farmacia.',
  });
  expect(m4.llamadas).toHaveLength(1);
});
it('el 404 de negocio no cuenta para el circuito', async () => {
  m4.responder(404, noExiste);
  for (let i = 0; i < 6; i++) await obtener().catch(() => undefined);
  expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
  expect(m4.llamadas).toHaveLength(6);
});
it('M4 caído', async () => {
  m4.colgar();
  const peticion = jest.spyOn(HttpService.prototype, 'request');
  await expect(buscar()).rejects.toMatchObject(caido);
  expect(peticion).toHaveBeenCalledWith(expect.objectContaining({ timeout: 500 }));
  expect(m4.llamadas).toHaveLength(1);
});
it.each([400, 401, 403, 422, 500, 503])('HTTP %i produce 424', async (estado) => {
  m4.responder(estado, noExiste);
  await expect(obtener()).rejects.toMatchObject(caido);
});
it.each([201, 204, 302])(
  'HTTP %i fuera de contrato produce 424 y cuenta como fallo del circuito',
  async (estado) => {
    m4.responder(estado, pagina);
    for (let i = 0; i < 4; i++) await expect(buscar()).rejects.toMatchObject(caido);
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
    await expect(buscar()).rejects.toMatchObject(caido);
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(true);
  },
);
it('un 201 con el cuerpo del producto tampoco se acepta en el detalle', async () => {
  m4.responder(201, alimento);
  await expect(obtener()).rejects.toMatchObject(caido);
});
it('error de red', async () => {
  m4.cortarConexion();
  await expect(buscar()).rejects.toMatchObject(caido);
});
it.each([
  'sin JSON',
  {},
  { ...noExiste, mensaje: undefined },
  { ...noExiste, fecha: undefined },
  { ...noExiste, codigoError: 'OTRO' },
  { ...noExiste, detalles: 'q' },
  { ...noExiste, detalles: [{ campo: 'q' }] },
  { ...noExiste, detalles: [null] },
  { ...noExiste, ruta: 5 },
])('404 fuera de contrato %j', async (cuerpo) => {
  m4.responder(404, cuerpo);
  await expect(obtener()).rejects.toMatchObject(caido);
});
it('un 404 de negocio con detalles bien formados se traduce como 404', async () => {
  m4.responder(404, { ...noExiste, detalles: [{ campo: 'productoId', problema: 'No existe.' }] });
  await expect(obtener()).rejects.toMatchObject({ http: 404, codigo: noExiste.codigoError });
});
it('la búsqueda no admite 404 de negocio', async () => {
  m4.responder(404, noExiste);
  await expect(buscar()).rejects.toMatchObject(caido);
});
it('rechaza un importe como número JSON', async () => {
  m4.responder(200, { ...alimento, precioBase: 12500.5 });
  await expect(obtener()).rejects.toMatchObject(caido);
});
it.each([
  '{',
  null,
  { ...pagina, total: undefined },
  { ...pagina, items: [alimento, { ...alimento, codigo: undefined }] },
  { ...pagina, items: [{ ...alimento, lotes: [{ ...alimento.lotes[0], cantidadDisponible: 0 }] }] },
])('200 malformado %j invalida la búsqueda completa', async (cuerpo) => {
  m4.responder(200, cuerpo);
  await expect(buscar()).rejects.toMatchObject(caido);
});
it('al quinto fallo abre para ambas rutas y prueba a los 30 s', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  m4.responder(503);
  for (let i = 0; i < 4; i++) await expect(buscar()).rejects.toMatchObject(caido);
  expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
  m4.responder(404, { ...noExiste, codigoError: 'OTRO' });
  await expect(obtener()).rejects.toMatchObject(caido);
  expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(true);
  await jest.advanceTimersByTimeAsync(29999);
  m4.responder(200, pagina);
  await expect(buscar()).rejects.toMatchObject(caido);
  expect(m4.llamadas).toHaveLength(5);
  await jest.advanceTimersByTimeAsync(1);
  await expect(buscar()).resolves.toEqual(pagina);
  expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
  expect(m4.llamadas).toHaveLength(6);
});
