// Feature M3-012
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { OTRO_CAJERO } from '../support/caja';
import {
  cargoDe,
  prepararAppFacturas,
  productoExcluido,
  TUTOR_ID,
} from '../support/facturar-cuenta';
import { pacientesSimulados } from '../support/pacientes';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../support/tokens';

let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
let clinica: string, facturaId: string, sesionCajaId: string;
const http = () => request(t.app.getHttpServer());
const cabeceras = (sede = SEDE_1, usuario = USUARIO_1, c = clinica) => ({
  Authorization: t.token(c, 'CAJERO', [SEDE_1, SEDE_2], usuario),
  'X-Sede-Id': sede,
});
const abrir = async (h = cabeceras()) =>
  (await http().post('/api/cajas/sesiones').set(h).send({ baseInicial: '0' }).expect(201)).body
    .sesionCajaId;
const ruta = (id = facturaId) => '/api/facturas/' + id + '/pagos';
const reversion = (id: string) => '/api/pagos/' + id + '/devolucion';
const efectivo = { medio: 'EFECTIVO', valor: '89400', recibido: '100000' };
const tarjeta = { medio: 'TARJETA_CREDITO', valor: '50000', referencia: '  Visa 123  ' };
const pagar = (entrada: object = efectivo, id = facturaId) =>
  http().post(ruta(id)).set(cabeceras()).send(entrada);
const motivo = 'Se cobró dos veces';
const devolver = (id: string, h = cabeceras()) =>
  http()
    .post(reversion(id))
    .set(h)
    .send({ motivo: ' ' + motivo + ' ' });
const listar = async (rol = 'CAJERO') =>
  (await http().get(ruta()).set('Authorization', t.token(clinica, rol)).expect(200)).body.items;
const detalle = async () =>
  (
    await http()
      .get('/api/facturas/' + facturaId)
      .set('Authorization', t.token(clinica))
      .expect(200)
  ).body;
beforeAll(async () => {
  t = await prepararAppFacturas({ pacientes: pacientesSimulados() });
  await t.iniciar();
}, 60000);
afterAll(async () => {
  await t?.cerrar();
}, 30000);
beforeEach(async () => {
  clinica = randomUUID();
  await t.configurarClinica(clinica);
  const cargoIds = [cargoDe(), productoExcluido()].map(
    (c) => t.almacen.agregarCargo(clinica, c).cargoId,
  );
  facturaId = (
    await http()
      .post('/api/facturas')
      .set(cabeceras())
      .send({ tutorId: TUTOR_ID, cargoIds })
      .expect(201)
  ).body.facturaId;
  sesionCajaId = await abrir();
});
it('Pago total', async () => {
  const { body } = await pagar().expect(201);
  expect(body).toEqual({
    pagoId: expect.any(String),
    saldo: '0.00',
    estadoPago: 'PAGADA',
    cambio: '10600.00',
  });
  const items = await listar('ADMIN_CLINICA');
  expect(items).toEqual([
    {
      pagoId: body.pagoId,
      tipo: 'PAGO',
      medio: 'EFECTIVO',
      valor: '89400.00',
      referencia: null,
      recibido: '100000.00',
      cambio: '10600.00',
      pagoOriginalId: null,
      motivo: null,
      devuelto: false,
      sedeId: SEDE_1,
      sesionCajaId,
      registradoPor: USUARIO_1,
      registradoEn: expect.stringMatching(/-05:00$/),
    },
  ]);
  expect(await detalle()).toMatchObject({
    pagos: items,
    version: 2,
    saldo: '0.00',
    estadoPago: 'PAGADA',
  });
  expect((await pagar().expect(409)).body.codigoError).toBe('PAGO_EXCEDE_SALDO');
});
it('Pago mixto', async () => {
  expect((await pagar(tarjeta).expect(201)).body).toMatchObject({
    saldo: '39400.00',
    estadoPago: 'PARCIAL',
    cambio: null,
  });
  expect((await listar())[0]).toMatchObject({
    referencia: 'Visa 123',
    recibido: null,
    cambio: null,
  });
  expect(
    (await pagar({ ...efectivo, valor: '39400', recibido: '39400' }).expect(201)).body,
  ).toMatchObject({ estadoPago: 'PAGADA', cambio: '0.00', saldo: '0.00' });
  const items = await listar();
  const ids = items.map((p: { pagoId: string }) => p.pagoId);
  expect(ids).toHaveLength(2);
  expect(ids).toEqual([...ids].sort());
  expect((await detalle()).pagos).toEqual(items);
});
it('Excede saldo', async () => {
  await pagar(tarjeta).expect(201);
  expect((await pagar(tarjeta).expect(409)).body).toMatchObject({
    codigoError: 'PAGO_EXCEDE_SALDO',
    mensaje: 'El pago supera el saldo de la factura.',
  });
  expect(await detalle()).toMatchObject({ saldo: '39400.00', version: 2 });
  expect(await listar()).toHaveLength(1);
});
it.each([
  ['medio', { ...efectivo, medio: 'CHEQUE' }],
  ['recibido', { medio: 'EFECTIVO', valor: efectivo.valor }],
] as const)('rechaza el pago por el campo %s sin registrar movimientos', async (campo, entrada) => {
  expect((await pagar(entrada).expect(400)).body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: [{ campo }],
  });
  expect(await listar()).toEqual([]);
  expect(await detalle()).toMatchObject({ version: 1, saldo: '89400.00', estadoPago: 'PENDIENTE' });
});
it('Sin referencia', async () => {
  expect((await pagar({ ...tarjeta, referencia: ' ' }).expect(400)).body).toMatchObject({
    codigoError: 'REFERENCIA_REQUERIDA',
    mensaje: 'Los pagos con tarjeta o transferencia necesitan referencia.',
  });
});
it('Anulada', async () => {
  t.almacen.facturas.find((f) => f.facturaId === facturaId)!.estado = 'ANULADA';
  expect((await pagar().expect(409)).body).toMatchObject({
    codigoError: 'FACTURA_ANULADA',
    mensaje: 'La factura está anulada.',
  });
  expect(await listar()).toEqual([]);
});
it('Devolución', async () => {
  const { pagoId } = (await pagar().expect(201)).body;
  const h = cabeceras(SEDE_2, OTRO_CAJERO);
  const segunda = await abrir(h);
  const { body } = await devolver(pagoId, h).expect(201);
  expect(body).toEqual({
    devolucionId: expect.any(String),
    saldo: '89400.00',
    estadoPago: 'PENDIENTE',
  });
  const items = await listar();
  expect(items).toHaveLength(2);
  expect(items).toContainEqual(expect.objectContaining({ pagoId, devuelto: true, sesionCajaId }));
  expect(items).toContainEqual({
    pagoId: body.devolucionId,
    tipo: 'DEVOLUCION',
    medio: 'EFECTIVO',
    valor: '89400.00',
    referencia: null,
    recibido: null,
    cambio: null,
    motivo,
    pagoOriginalId: pagoId,
    devuelto: false,
    sedeId: SEDE_2,
    sesionCajaId: segunda,
    registradoPor: OTRO_CAJERO,
    registradoEn: expect.any(String),
  });
  expect(await detalle()).toMatchObject({ pagos: items, version: 3, estadoPago: 'PENDIENTE' });
  expect((await devolver(body.devolucionId).expect(404)).body.codigoError).toBe(
    'PAGO_NO_ENCONTRADO',
  );
});
it('el arqueo separa los medios y la devolución de un pago mixto deja saldo parcial', async () => {
  const { pagoId } = (await pagar(tarjeta).expect(201)).body;
  await pagar({ ...efectivo, valor: '39400' }).expect(201);
  expect((await devolver(pagoId).expect(201)).body).toMatchObject({
    saldo: '50000.00',
    estadoPago: 'PARCIAL',
  });
  const { body } = await http()
    .post('/api/cajas/sesiones/' + sesionCajaId + '/cierre')
    .set(cabeceras())
    .send({ version: 1, efectivoContado: '39000' })
    .expect(200);
  expect(body).toMatchObject({
    efectivoEsperado: '39400.00',
    diferencia: '-400.00',
    totalesPorMedio: {
      EFECTIVO: { pagos: '39400.00', devoluciones: '0.00', neto: '39400.00' },
      TARJETA_CREDITO: { pagos: '50000.00', devoluciones: '50000.00', neto: '0.00' },
    },
  });
});
it('el desbordamiento del arqueo rechaza el cierre y conserva la caja abierta', async () => {
  const h = cabeceras(SEDE_2, OTRO_CAJERO);
  const { sesionCajaId: id } = (
    await http()
      .post('/api/cajas/sesiones')
      .set(h)
      .send({ baseInicial: '9999999999.99' })
      .expect(201)
  ).body;
  const { pagoId } = (await http().post(ruta()).set(h).send(efectivo).expect(201)).body;
  const { body } = await http()
    .post('/api/cajas/sesiones/' + id + '/cierre')
    .set(h)
    .send({ version: 1, efectivoContado: '0' })
    .expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: [
      { campo: 'efectivoContado', problema: 'El arqueo excede el importe máximo permitido.' },
    ],
  });
  expect((await http().get('/api/cajas/sesiones/actual').set(h).expect(400)).body).toMatchObject({
    codigoError: body.codigoError,
    detalles: body.detalles,
  });
  await devolver(pagoId, h).expect(201);
  expect((await http().get('/api/cajas/sesiones/actual').set(h).expect(200)).body).toMatchObject({
    efectivoEsperado: '9999999999.99',
    sesionCajaId: id,
    estado: 'ABIERTA',
    version: 1,
  });
});
it('Doble devolución', async () => {
  const { pagoId } = (await pagar(tarjeta).expect(201)).body;
  await devolver(pagoId).expect(201);
  expect((await devolver(pagoId).expect(409)).body).toMatchObject({
    codigoError: 'PAGO_YA_DEVUELTO',
    mensaje: 'El pago ya fue devuelto.',
  });
  expect(await listar()).toHaveLength(2);
  expect((await detalle()).version).toBe(3);
});
it('sin edición ni borrado del pago original', async () => {
  const { pagoId } = (await pagar().expect(201)).body;
  const antes = await listar();
  for (const metodo of ['put', 'patch', 'delete'] as const)
    await http()
      [metodo]('/api/pagos/' + pagoId)
      .set(cabeceras())
      .expect(404);
  expect(await listar()).toEqual(antes);
});
it('roles y sede de los tres endpoints', async () => {
  for (const url of [ruta(), reversion(randomUUID())]) {
    await http().post(url).expect(401);
    await http()
      .post(url)
      .set('Authorization', t.token(clinica, 'ADMIN_CLINICA'))
      .set('X-Sede-Id', SEDE_1)
      .expect(403);
    for (const sede of [undefined, SEDE_2]) {
      const p = http().post(url).set('Authorization', t.token(clinica));
      if (sede) p.set('X-Sede-Id', sede);
      expect((await p.expect(403)).body.codigoError).toBe('SEDE_NO_PERMITIDA');
    }
  }
  await http().get(ruta()).expect(401);
  await http().get(ruta()).set('Authorization', t.token(clinica, 'VETERINARIO')).expect(403);
  for (const rol of ['CAJERO', 'ADMIN_CLINICA']) expect(await listar(rol)).toEqual([]);
});
it('rechaza datos inválidos, valor inválido y efectivo insuficiente', async () => {
  for (const [valor, codigo] of [
    [1, 'DATOS_INVALIDOS'],
    ['0', 'VALOR_INVALIDO'],
    ['100001', 'EFECTIVO_INSUFICIENTE'],
  ] as const)
    expect((await pagar({ ...efectivo, valor }).expect(400)).body.codigoError).toBe(codigo);
  expect(
    (
      await http()
        .post(reversion(randomUUID()))
        .set(cabeceras())
        .send({ motivo: 'corto' })
        .expect(400)
    ).body.codigoError,
  ).toBe('DATOS_INVALIDOS');
  expect(await listar()).toEqual([]);
});
it('exige caja de la sede en ambas escrituras y permite factura de otra sede', async () => {
  const h = cabeceras(SEDE_2, OTRO_CAJERO);
  for (const headers of [h, cabeceras(SEDE_2)]) {
    expect(
      (await http().post(ruta()).set(headers).send(efectivo).expect(409)).body.codigoError,
    ).toBe('CAJA_NO_ABIERTA');
    expect((await devolver(randomUUID(), headers).expect(409)).body.codigoError).toBe(
      'CAJA_NO_ABIERTA',
    );
  }
  const segunda = await abrir(h);
  await http().post(ruta()).set(h).send(efectivo).expect(201);
  expect(await listar()).toMatchObject([{ sedeId: SEDE_2, sesionCajaId: segunda }]);
});
it('identificadores inválidos, inexistentes y de otra clínica', async () => {
  const { pagoId } = (await pagar().expect(201)).body;
  const h = cabeceras(SEDE_1, USUARIO_1, randomUUID());
  await abrir(h);
  for (const [id, p, headers] of [
    ['mal', 'mal', cabeceras()],
    [randomUUID(), randomUUID(), cabeceras()],
    [facturaId, pagoId, h],
  ] as const) {
    expect((await http().get(ruta(id)).set(headers).expect(404)).body.codigoError).toBe(
      'FACTURA_NO_ENCONTRADA',
    );
    expect(
      (await http().post(ruta(id)).set(headers).send(efectivo).expect(404)).body.codigoError,
    ).toBe('FACTURA_NO_ENCONTRADA');
    expect((await devolver(p, headers).expect(404)).body.codigoError).toBe('PAGO_NO_ENCONTRADO');
  }
});
it('OpenAPI indica roles, sede solo en escrituras, ejemplos y errores', async () => {
  const { paths } = (await http().get('/docs-json').expect(200)).body;
  const pagos = paths[ruta('{facturaId}')];
  for (const op of [pagos.post, pagos.get, paths[reversion('{pagoId}')].post]) {
    const consulta = op === pagos.get;
    expect(op.description).toContain('CAJERO');
    if (consulta) expect(op.description).toContain('ADMIN_CLINICA');
    expect(
      op.parameters.some(
        (p: { name: string; required: boolean }) => p.name === 'X-Sede-Id' && p.required,
      ),
    ).toBe(!consulta);
    expect(op.responses[consulta ? 200 : 201].content['application/json'].example).toBeDefined();
    for (const estado of consulta ? [401, 403, 404] : [400, 401, 403, 404, 409])
      expect(op.responses[estado]).toBeDefined();
  }
});
