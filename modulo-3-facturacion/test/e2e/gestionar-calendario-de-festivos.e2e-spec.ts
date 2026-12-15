// Feature M3-003
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Festivo } from '../../src/domain/model/configuracion/festivo';
import { prepararAppFiscal } from '../support/configuracion-fiscal';
import { festivosEnMemoria } from '../support/festivos';
import { FESTIVO, recargosEnMemoria } from '../support/recargos';

const ruta = '/admin/festivos';
const carga = ruta + '/cargar-colombia';
let fiscal: Awaited<ReturnType<typeof prepararAppFiscal>>;
let admin: string;
beforeAll(async () => {
  fiscal = await prepararAppFiscal(
    undefined,
    undefined,
    { reglas: recargosEnMemoria().reglas },
    festivosEnMemoria(),
  );
  await fiscal.iniciar();
}, 60000);
afterAll(async () => {
  await fiscal?.cerrar();
}, 60000);
beforeEach(() => {
  admin = fiscal.token(randomUUID());
});
const http = () => request(fiscal.app.getHttpServer());
const listar = (anio: unknown = 2027, token = admin) =>
  http().get(ruta).set('Authorization', token).query({ anio });
const cargar = (datos: object = { anio: 2027 }) =>
  http().post(carga).set('Authorization', admin).send(datos);
const agregar = (datos: object, token = admin) =>
  http().post(ruta).set('Authorization', token).send(datos);
const quitar = (id: string, token = admin) =>
  http()
    .delete(ruta + '/' + id)
    .set('Authorization', token);
const propio = { fecha: '2027-07-20', nombre: 'Fiesta local' };
it('Cargar año', async () => {
  await listar().expect(200, { items: [] });
  await cargar().expect(200, { creados: 18, existentes: 0 });
  const items: Festivo[] = (await listar().expect(200)).body.items;
  expect(items).toHaveLength(18);
  expect(items.every((f) => f.origen === 'CALCULADO')).toBe(true);
  expect(items[1]).toEqual({
    id: expect.any(String),
    fecha: '2027-01-11',
    nombre: 'Reyes Magos',
    origen: 'CALCULADO',
  });
  expect(items.map((f) => f.fecha)).toEqual(items.map((f) => f.fecha).sort());
  await listar(2026).expect(200, { items: [] });
});
it('Sin duplicados', async () => {
  await cargar().expect(200);
  const antes = (await listar()).body;
  await cargar().expect(200, { creados: 0, existentes: 18 });
  await listar().expect(200, antes);
});
it('Festivo propio', async () => {
  const { body } = await agregar({ ...propio, nombre: '  Fiesta local  ' }).expect(201);
  expect(body).toEqual({ ...propio, id: expect.any(String), origen: 'MANUAL' });
  await cargar().expect(200, { creados: 17, existentes: 1 });
  expect((await listar()).body.items).toContainEqual(body);
  await quitar(body.id).expect(204);
  await cargar().expect(200, { creados: 1, existentes: 17 });
});
it('Fecha repetida', async () => {
  await cargar().expect(200);
  expect((await agregar(propio).expect(409)).body).toMatchObject({
    codigoError: 'FESTIVO_DUPLICADO',
    mensaje: 'Ya existe un festivo en esa fecha.',
  });
});
it('Quitar festivo', async () => {
  await cargar().expect(200, { creados: 18, existentes: 0 });
  const { items } = (await listar()).body;
  expect(items).toHaveLength(18);
  const navidad = items.find((f: Festivo) => f.fecha === '2027-12-25');
  await http().put('/admin/recargos/FESTIVO').set('Authorization', admin).send(FESTIVO).expect(200);
  const simular = () =>
    http()
      .get('/admin/recargos/simulacion')
      .set('Authorization', admin)
      .query({ fechaHora: '2027-12-26T04:30:00Z', categoriaServicio: 'URGENCIA' });
  const previo = (await simular().expect(200, { tipo: 'FESTIVO', porcentaje: '25.00' })).body;
  await quitar(navidad.id).expect(204, '');
  await simular().expect(200, { tipo: null, porcentaje: '0.00' });
  expect(previo).toEqual({ tipo: 'FESTIVO', porcentaje: '25.00' });
  await cargar().expect(200, { creados: 1, existentes: 17 });
  await simular().expect(200, previo);
});
it('Id inválido, ajeno, inexistente o ya borrado da el mismo 404', async () => {
  const otro = fiscal.token(randomUUID());
  const { body } = await agregar(propio).expect(201);
  await listar(2027, otro).expect(200, { items: [] });
  await agregar(propio, otro).expect(201);
  const error = { codigoError: 'FESTIVO_NO_ENCONTRADO', mensaje: 'El festivo no existe.' };
  for (const id of ['incorrecto', randomUUID(), body.id])
    expect((await quitar(id, otro).expect(404)).body).toMatchObject(error);
  await quitar(body.id.toUpperCase()).expect(204);
  expect((await quitar(body.id).expect(404)).body).toMatchObject(error);
});
it.each([2019, 2101, 2027.5, 'abc', '', undefined])(
  'Año inválido %p en consulta y carga',
  async (anio) => {
    const error = { codigoError: 'ANIO_INVALIDO', mensaje: 'El año debe estar entre 2020 y 2100.' };
    expect(
      (await http().get(ruta).set('Authorization', admin).query({ anio }).expect(400)).body,
    ).toMatchObject(error);
    expect((await cargar({ anio }).expect(400)).body).toMatchObject(error);
  },
);
it('El cuerpo exige año entero y el pipe rechaza campos adicionales', async () => {
  for (const anio of [null, true, '2027', [2027]])
    expect((await cargar({ anio }).expect(400)).body.codigoError).toBe('ANIO_INVALIDO');
  expect((await cargar({ anio: 2027, otra: true }).expect(400)).body.codigoError).toBe(
    'DATOS_INVALIDOS',
  );
  expect((await agregar({ ...propio, origen: 'MANUAL' }).expect(400)).body.codigoError).toBe(
    'DATOS_INVALIDOS',
  );
});
it.each([
  ['fecha', '2027-02-30'],
  ['fecha', '2019-12-31'],
  ['fecha', '2101-01-01'],
  ['fecha', '2027-1-01'],
  ['fecha', null],
  ['nombre', '   '],
  ['nombre', 'x'.repeat(101)],
  ['nombre', 123],
  ['nombre', undefined],
] as const)('Devuelve detalles para %s inválido %p', async (campo, valor) => {
  const { body } = await agregar({ ...propio, [campo]: valor }).expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: [{ campo, problema: expect.any(String) }],
  });
});
it.each([2020, 2100])('Admite fechas pasadas y futuras del año %i', async (anio) => {
  const { body } = await agregar({ fecha: anio + '-12-31', nombre: 'Cierre' }).expect(201);
  await listar(anio).expect(200, { items: [body] });
  await cargar({ anio }).expect(200);
});
it('Solo ADMIN_CLINICA sin exigir sede activa', async () => {
  for (const operacion of [
    () => http().get(ruta),
    () => http().post(carga),
    () => http().post(ruta),
    () => http().delete(ruta + '/' + randomUUID()),
  ]) {
    await operacion().expect(401);
    await operacion().set('Authorization', fiscal.token(randomUUID(), 'CAJERO')).expect(403);
  }
});
it('OpenAPI anuncia rol, cabecera, ejemplos y errores', async () => {
  const { body } = await http().get('/docs-json').expect(200);
  for (const [path, metodo, estado, fallo, codigo] of [
    [ruta, 'get', '200', '400', 'ANIO_INVALIDO'],
    [carga, 'post', '200', '400', 'ANIO_INVALIDO'],
    [ruta, 'post', '201', '409', 'FESTIVO_DUPLICADO'],
    [ruta + '/{festivoId}', 'delete', '204', '404', 'FESTIVO_NO_ENCONTRADO'],
  ]) {
    const op = body.paths[path][metodo];
    expect(op.security).toContainEqual({ bearer: [] });
    expect(op.description).toContain('ADMIN_CLINICA');
    expect(op.parameters).toContainEqual(expect.objectContaining({ name: 'X-Correlacion-Id' }));
    expect(op.responses['401'].description).toContain('NO_AUTENTICADO');
    expect(op.responses['403'].description).toContain('PROHIBIDO');
    expect(op.responses[fallo].description).toContain(codigo);
    if (estado !== '204')
      expect(op.responses[estado].content['application/json'].example).toBeDefined();
    else expect(op.responses[estado]).toBeDefined();
  }
});
