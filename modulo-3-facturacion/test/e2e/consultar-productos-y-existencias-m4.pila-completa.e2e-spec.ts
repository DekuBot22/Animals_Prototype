// Feature M3-007
import request from 'supertest';
import { appConPilaCompleta } from '../support/app-consultas';
import { iniciarProveedor } from '../support/consulta-http';
import { alimento, pagina } from '../support/farmacia';
import { SEDE_1 } from '../support/tokens';

// Sin reemplazar FARMACIA_PORT: el cliente HTTP real habla con un servidor local que hace de M4.
let m4: Awaited<ReturnType<typeof iniciarProveedor>>;
let m1: Awaited<ReturnType<typeof iniciarProveedor>>;
let caja: Awaited<ReturnType<typeof appConPilaCompleta>>;
const correlacion = 'f3a1c2d4-5b6e-4f70-8a9b-0c1d2e3f4a5b';
beforeAll(async () => {
  m4 = await iniciarProveedor('FARMACIA');
  m1 = await iniciarProveedor('PACIENTES');
  caja = await appConPilaCompleta({ farmacia: m4.url, pacientes: m1.url });
}, 60000);
afterAll(async () => {
  await caja?.app.close();
  await m4?.cerrar();
  await m1?.cerrar();
});
beforeEach(() => {
  m4.llamadas.length = 0;
  m1.llamadas.length = 0;
});
const get = (url: string, token: string) =>
  request(caja.app.getHttpServer())
    .get(url)
    .set('Authorization', token)
    .set('X-Sede-Id', SEDE_1)
    .set('X-Correlacion-Id', correlacion);

it('la búsqueda del cajero llega a M4 con su sede, su sesión y su correlación, y vuelve traducida', async () => {
  const token = caja.token('CAJERO');
  m4.responder(200, { ...pagina, extra: 'oculto' });
  const { body } = await get('/api/farmacia/productos?q=%20alimento%20', token).expect(200);
  expect(body).toEqual(pagina);
  expect(m1.llamadas).toHaveLength(0);
  expect(m4.llamadas).toHaveLength(1);
  const [llamada] = m4.llamadas;
  expect(llamada.metodo).toBe('GET');
  expect(llamada.url.pathname).toBe('/api/productos');
  expect(Object.fromEntries(llamada.url.searchParams)).toEqual({ q: 'alimento' });
  expect(llamada.cabeceras).toMatchObject({
    'x-sede-id': SEDE_1,
    authorization: token,
    'x-modulo-cliente': 'FACTURACION',
    'x-correlacion-id': correlacion,
  });
});

it('el detalle del producto también reenvía la sede y la sesión', async () => {
  const token = caja.token('CAJERO');
  m4.responder(200, alimento);
  await get('/api/farmacia/productos/' + alimento.productoId, token).expect(200, alimento);
  expect(m4.llamadas[0].url.pathname).toBe('/api/productos/' + alimento.productoId);
  expect(m4.llamadas[0].cabeceras).toMatchObject({
    'x-sede-id': SEDE_1,
    authorization: token,
    'x-modulo-cliente': 'FACTURACION',
    'x-correlacion-id': correlacion,
  });
  expect(m1.llamadas).toHaveLength(0);
});

it('una búsqueda de más de 100 caracteres no llega a M4 y no cuenta para el circuito', async () => {
  m4.responder(200, pagina);
  const token = caja.token('CAJERO');
  for (let i = 0; i < 6; i++) {
    const { body } = await get('/api/farmacia/productos?q=' + 'a'.repeat(101), token).expect(400);
    expect(body.codigoError).toBe('DATOS_INVALIDOS');
  }
  expect(m4.llamadas).toHaveLength(0);
  await get('/api/farmacia/productos?q=alimento', token).expect(200, pagina);
  expect(m4.llamadas).toHaveLength(1);
});
