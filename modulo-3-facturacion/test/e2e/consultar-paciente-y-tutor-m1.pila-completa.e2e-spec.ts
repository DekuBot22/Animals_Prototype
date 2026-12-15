// Feature M3-009
import request from 'supertest';
import { appConPilaCompleta } from '../support/app-consultas';
import { iniciarProveedor } from '../support/consulta-http';
import { tutor } from '../support/pacientes';
import { SEDE_1 } from '../support/tokens';

// Sin reemplazar PACIENTES_PORT: el cliente HTTP real habla con un servidor local que hace de M1.
let m4: Awaited<ReturnType<typeof iniciarProveedor>>;
let m1: Awaited<ReturnType<typeof iniciarProveedor>>;
let facturas: Awaited<ReturnType<typeof appConPilaCompleta>>;
const correlacion = 'f3a1c2d4-5b6e-4f70-8a9b-0c1d2e3f4a5b';
beforeAll(async () => {
  m4 = await iniciarProveedor('FARMACIA');
  m1 = await iniciarProveedor('PACIENTES');
  facturas = await appConPilaCompleta({ farmacia: m4.url, pacientes: m1.url });
}, 60000);
afterAll(async () => {
  await facturas?.app.close();
  await m4?.cerrar();
  await m1?.cerrar();
});
beforeEach(() => {
  m4.llamadas.length = 0;
  m1.llamadas.length = 0;
});

it('la consulta del tutor llega a M1 sin X-Sede-Id, con su sesión y su correlación, y no toca a M4', async () => {
  const token = facturas.token('CAJERO');
  m1.responder(200, { ...tutor, interno: 'oculto' });
  const { body } = await request(facturas.app.getHttpServer())
    .get('/api/pacientes/tutores/' + tutor.tutorId)
    .set('Authorization', token)
    .set('X-Sede-Id', SEDE_1)
    .set('X-Correlacion-Id', correlacion)
    .expect(200);
  expect(body).toEqual(tutor);
  expect(m4.llamadas).toHaveLength(0);
  expect(m1.llamadas).toHaveLength(1);
  const [llamada] = m1.llamadas;
  expect(llamada.metodo).toBe('GET');
  expect(llamada.url.pathname).toBe('/api/tutores/' + tutor.tutorId);
  expect(llamada.cabeceras).not.toHaveProperty('x-sede-id');
  expect(llamada.cabeceras).toMatchObject({
    authorization: token,
    'x-modulo-cliente': 'FACTURACION',
    'x-correlacion-id': correlacion,
  });
});
