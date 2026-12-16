// Feature M3-011
// Feature M3-008
import request from 'supertest';
import type { ResumenDePagos } from '../../src/domain/ports/out/caja/pagos-de-sesion.port';
import { PagosDeSesionNeutro } from '../../src/infrastructure/adapters/out/caja/pagos-de-sesion-neutro';
import { prepararCaja, OTRO_CAJERO, MEDIANOCHE } from '../support/caja';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../support/tokens';

const ruta = '/api/cajas/sesiones';
const cierre = { efectivoContado: '345000', version: 1 };
let t: Awaited<ReturnType<typeof prepararCaja>>;
let resumen: ResumenDePagos;
const http = () => request(t.app.getHttpServer());
const abrir = (sede = SEDE_1, usuario = USUARIO_1) =>
  http()
    .post(ruta)
    .set('Authorization', t.token('CAJERO', usuario))
    .set('X-Sede-Id', sede)
    .send({ baseInicial: '100000' });
const actual = () =>
  http()
    .get(ruta + '/actual')
    .set('Authorization', t.token());
const cerrar = (id: string, entrada: object = cierre, usuario = USUARIO_1) =>
  http()
    .post(ruta + '/' + id + '/cierre')
    .set('Authorization', t.token('CAJERO', usuario))
    .send(entrada);
const listar = () => http().get(ruta).set('Authorization', t.token('ADMIN_CLINICA'));

beforeAll(async () => {
  t = await prepararCaja({ pagos: { resumen: async () => resumen } });
}, 60000);
afterAll(async () => {
  await t?.cerrar();
}, 60000);
beforeEach(async () => {
  t.filas.length = 0;
  t.reloj.instante = MEDIANOCHE;
  resumen = await new PagosDeSesionNeutro().resumen();
  resumen.pagos.push({ pagoId: 'p1', tipo: 'PAGO', medio: 'EFECTIVO', valor: '250000.00' });
  resumen.totalesPorMedio.EFECTIVO = {
    pagos: '250000.00',
    devoluciones: '0.00',
    neto: '250000.00',
  };
});

it('Abrir', async () => {
  expect((await actual().expect(409)).body).toMatchObject({
    codigoError: 'CAJA_NO_ABIERTA',
    mensaje: 'El usuario no tiene una caja abierta en la sede.',
  });
  const { body } = await abrir().expect(201);
  expect(body).toEqual({
    sesionCajaId: expect.any(String),
    abiertaEn: '2027-01-01T00:00:00-05:00',
  });
  expect((await actual().expect(200)).body).toEqual({
    ...body,
    ...resumen,
    cajeroNombre: 'Ana Pérez',
    sedeId: SEDE_1,
    estado: 'ABIERTA',
    version: 1,
    baseInicial: '100000.00',
    efectivoEsperado: '350000.00',
    deDiasAnteriores: false,
  });
});
it('Doble apertura', async () => {
  await abrir().expect(201);
  expect((await abrir(SEDE_2).expect(409)).body).toMatchObject({
    codigoError: 'CAJA_YA_ABIERTA',
    mensaje: 'El usuario ya tiene una caja abierta.',
  });
  expect(t.filas).toHaveLength(1);
});
it('Cerrar', async () => {
  const {
    body: { sesionCajaId: id },
  } = await abrir().expect(201);
  const { body } = await cerrar(id, { ...cierre, observaciones: '   Turno de mañana   ' }).expect(
    200,
  );
  expect(body).toEqual({
    efectivoEsperado: '350000.00',
    efectivoContado: '345000.00',
    diferencia: '-5000.00',
    totalesPorMedio: resumen.totalesPorMedio,
  });
  expect(t.filas[0]).toMatchObject({
    ...body,
    estado: 'CERRADA',
    observaciones: 'Turno de mañana',
    version: 2,
    cerradaEn: expect.any(Date),
  });
  await actual().expect(409);
  await abrir(SEDE_2).expect(201);
});
it('Cerrada', async () => {
  const {
    body: { sesionCajaId: id },
  } = await abrir().expect(201);
  await cerrar(id).expect(200);
  expect((await cerrar(id).expect(409)).body).toMatchObject({
    codigoError: 'SESION_CAJA_CERRADA',
    mensaje: 'La sesión de caja ya está cerrada.',
  });
});
it('Arqueos', async () => {
  t.reloj.instante = '2026-12-31T04:59:59Z';
  await abrir().expect(201);
  const {
    body: { sesionCajaId: id },
  } = await actual().expect(200);
  await cerrar(id, { ...cierre, observaciones: 'Faltante' }).expect(200);
  t.reloj.instante = '2027-01-01T04:59:59Z';
  const b = await abrir(SEDE_2).expect(201);
  await cerrar(b.body.sesionCajaId).expect(200);
  resumen.totalesPorMedio.EFECTIVO.pagos = '0.00';
  t.reloj.instante = MEDIANOCHE;
  await abrir().expect(201);
  const semana = { desde: '2026-12-25', hasta: '2026-12-31' };
  const { body } = await listar().query(semana).expect(200);
  expect(body).toMatchObject({
    pagina: 1,
    tamanoPagina: 20,
    total: 2,
    items: [
      { sedeId: SEDE_2, sesionCajaId: b.body.sesionCajaId },
      {
        sesionCajaId: id,
        cajeroId: USUARIO_1,
        cajeroNombre: 'Ana Pérez',
        sedeId: SEDE_1,
        estado: 'CERRADA',
        baseInicial: '100000.00',
        efectivoEsperado: '350000.00',
        efectivoContado: '345000.00',
        diferencia: '-5000.00',
        totalesPorMedio: { EFECTIVO: { pagos: '250000.00' } },
        observaciones: 'Faltante',
        cerradaEn: expect.any(String),
        abiertaEn: expect.any(String),
      },
    ],
  });
  expect(
    (
      await listar()
        .query({ ...semana, sedeId: SEDE_1, cajeroId: USUARIO_1 })
        .expect(200)
    ).body.total,
  ).toBe(1);
  expect((await listar().query({ cajeroId: OTRO_CAJERO }).expect(200)).body.total).toBe(0);
  expect((await listar().query({ tamanoPagina: 1 }).expect(200)).body).toMatchObject({
    total: 3,
    items: [
      {
        estado: 'ABIERTA',
        efectivoContado: null,
        efectivoEsperado: null,
        diferencia: null,
        totalesPorMedio: null,
        cerradaEn: null,
        observaciones: null,
      },
    ],
  });
});
it('Dos cajeros en la misma sede y un intento de cerrar la caja de otro', async () => {
  const { body } = await abrir().expect(201);
  await abrir(SEDE_1, OTRO_CAJERO).expect(201);
  expect((await cerrar(body.sesionCajaId, cierre, OTRO_CAJERO).expect(403)).body.codigoError).toBe(
    'PROHIBIDO',
  );
  expect(t.filas.filter((s) => s.estado === 'ABIERTA')).toHaveLength(2);
});
it('Una caja de días anteriores se resalta y se puede cerrar', async () => {
  t.reloj.instante = '2027-01-01T04:59:59Z';
  const { body } = await abrir().expect(201);
  t.reloj.instante = MEDIANOCHE;
  expect((await actual().expect(200)).body.deDiasAnteriores).toBe(true);
  await cerrar(body.sesionCajaId).expect(200);
});
it('Las devoluciones que superan lo cobrado permiten un esperado negativo', async () => {
  resumen.totalesPorMedio.EFECTIVO = {
    pagos: '250000.00',
    devoluciones: '400000.00',
    neto: '-150000.00',
  };
  const { body } = await abrir().expect(201);
  expect((await actual().expect(200)).body.efectivoEsperado).toBe('-50000.00');
  expect(
    (await cerrar(body.sesionCajaId, { ...cierre, efectivoContado: '0' }).expect(200)).body,
  ).toMatchObject({ efectivoEsperado: '-50000.00', diferencia: '50000.00' });
});
it('Las cuatro rutas exigen sesión y su rol, solo la apertura exige sede', async () => {
  for (const [metodo, sufijo, rol] of [
    ['post', '', 'ADMIN_CLINICA'],
    ['get', '/actual', 'ADMIN_CLINICA'],
    ['post', '/' + SEDE_1 + '/cierre', 'ADMIN_CLINICA'],
    ['get', '', 'CAJERO'],
  ] as const) {
    const pedir = () => http()[metodo](ruta + sufijo);
    await pedir().expect(401);
    expect((await pedir().set('Authorization', t.token(rol)).expect(403)).body.codigoError).toBe(
      'PROHIBIDO',
    );
  }
  for (const sede of ['', USUARIO_1]) {
    const p = http().post(ruta).set('Authorization', t.token());
    if (sede) p.set('X-Sede-Id', sede);
    expect((await p.send({ baseInicial: '1' }).expect(403)).body.codigoError).toBe(
      'SEDE_NO_PERMITIDA',
    );
  }
});
it('Una sesión inexistente o un id inválido dan 404 y una versión anterior da 409', async () => {
  for (const id of ['x', SEDE_1])
    expect((await cerrar(id).expect(404)).body.codigoError).toBe('SESION_CAJA_NO_ENCONTRADA');
  const { body } = await abrir().expect(201);
  expect(
    (await cerrar(body.sesionCajaId, { ...cierre, version: 2 }).expect(409)).body.codigoError,
  ).toBe('VERSION_EN_CONFLICTO');
  await cerrar(body.sesionCajaId, { ...cierre, observaciones: ' ' + 'x'.repeat(500) + ' ' }).expect(
    200,
  );
});
it.each([undefined, 42, null, '-1', '1.234', 'no', '10000000000'])(
  'base y contado inválidos %p',
  async (valor) => {
    const codigo = typeof valor === 'string' ? 'VALOR_INVALIDO' : 'DATOS_INVALIDOS';
    const p = http().post(ruta).set('Authorization', t.token()).set('X-Sede-Id', SEDE_1);
    expect((await p.send({ baseInicial: valor }).expect(400)).body.codigoError).toBe(codigo);
    const { body } = await abrir().expect(201);
    expect(
      (await cerrar(body.sesionCajaId, { version: 1, efectivoContado: valor }).expect(400)).body
        .codigoError,
    ).toBe(codigo);
  },
);
it('Valida versión, observaciones, fechas, identificadores y paginación', async () => {
  for (const datos of [
    { version: undefined },
    { version: 0 },
    { version: 1.5 },
    { version: '1' },
    { observaciones: 'a'.repeat(501) },
    { observaciones: 5 },
  ]) {
    expect((await cerrar(SEDE_1, { ...cierre, ...datos }).expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
  }
  for (const query of [
    { desde: '2026-02-30' },
    { hasta: 'hoy' },
    { sedeId: 'x' },
    { cajeroId: 'x' },
    { pagina: 0 },
    { tamanoPagina: 101 },
  ]) {
    expect((await listar().query(query).expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
  }
});
it('fecha histórica de Bogotá en desde', async () => {
  const { body } = await listar().query({ desde: '1800-01-01' }).expect(400);
  expect(body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', detalles: [{ campo: 'desde' }] });
});
it.each(['desde', 'hasta'])('fecha extrema en %s devuelve 400 con el campo', async (campo) => {
  const { body } = await listar()
    .query({ [campo]: '9999-12-31' })
    .expect(400);
  expect(body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', detalles: [{ campo }] });
});
it('OpenAPI documenta las cuatro operaciones, la cabecera, los ejemplos y los errores', async () => {
  const {
    body: { paths },
  } = await http().get('/docs-json').expect(200);
  for (const [path, verbo, rol, estado] of [
    [ruta, 'post', 'CAJERO', 201],
    [ruta + '/actual', 'get', 'CAJERO', 200],
    [ruta + '/{sesionCajaId}/cierre', 'post', 'CAJERO', 200],
    [ruta, 'get', 'ADMIN_CLINICA', 200],
  ] as const) {
    const op = paths[path][verbo];
    expect(op.description).toContain(rol);
    expect(op.responses[estado].content['application/json'].example).toBeDefined();
    expect(op.responses[403].description).toContain('PROHIBIDO');
  }
  expect(paths[ruta].post.parameters).toContainEqual(
    expect.objectContaining({ name: 'X-Sede-Id', required: true }),
  );
  expect(paths[ruta + '/actual'].get.responses[409].description).toContain('CAJA_NO_ABIERTA');
});
