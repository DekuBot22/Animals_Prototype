// Feature M3-007
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../src/domain/errors/producto-no-encontrado.error';
import { FARMACIA_PORT } from '../../src/domain/ports/out/farmacia.port';
import { appConsultas } from '../support/app-consultas';
import { alimento, farmaciaSimulada, pagina } from '../support/farmacia';
import { SEDE_1, SEDE_2 } from '../support/tokens';

const farmacia = farmaciaSimulada();
const ruta = '/api/farmacia/productos';
const detalle = ruta + '/' + alimento.productoId;
let caja: Awaited<ReturnType<typeof appConsultas>>;
beforeAll(async () => {
  caja = await appConsultas(FARMACIA_PORT, farmacia);
}, 60000);
afterAll(async () => {
  await caja?.app.close();
});
beforeEach(() => {
  jest.clearAllMocks();
});
const http = () => request(caja.app.getHttpServer());
const get = (url: string, rol = 'CAJERO') =>
  http().get(url).set('Authorization', caja.token(rol)).set('X-Sede-Id', SEDE_1);
const error404 = {
  codigoError: 'PRODUCTO_NO_ENCONTRADO',
  mensaje: 'El producto no existe en Farmacia.',
};

it('Búsqueda', async () => {
  await get(ruta).query({ q: ' alimento ' }).expect(200, pagina);
  expect(farmacia.buscarProductos).toHaveBeenCalledWith({ q: 'alimento' });
});
it.each([true, false])('soloConExistencia %s llega como booleano', async (valor) => {
  await get(ruta)
    .query({ q: 'ab', soloConExistencia: String(valor) })
    .expect(200);
  expect(farmacia.buscarProductos).toHaveBeenCalledWith({ q: 'ab', soloConExistencia: valor });
});
it('Detalle como ADMIN_CLINICA', async () => {
  await get(detalle, 'ADMIN_CLINICA').expect(200, alimento);
  expect(farmacia.obtenerProducto).toHaveBeenCalledWith(alimento.productoId);
});
it('No existe', async () => {
  farmacia.obtenerProducto.mockRejectedValueOnce(new ProductoNoEncontradoError());
  expect((await get(detalle).expect(404)).body).toMatchObject({
    ...error404,
    ruta: detalle,
    correlacionId: expect.any(String),
  });
});
it('M4 caído', async () => {
  farmacia.buscarProductos.mockRejectedValueOnce(
    new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE'),
  );
  expect((await get(ruta).query({ q: 'alimento' }).expect(424)).body).toMatchObject({
    codigoError: 'FARMACIA_NO_DISPONIBLE',
    mensaje: 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.',
  });
});
it('Id inválido sin llamar a M4', async () => {
  expect((await get(ruta + '/invalido').expect(404)).body).toMatchObject(error404);
  expect(farmacia.obtenerProducto).not.toHaveBeenCalled();
});
it.each([
  ['q', undefined],
  ['q', ' a '],
  ['q', '   '],
  ['q', ['ab', 'cd']],
  ['soloConExistencia', '1'],
  ['soloConExistencia', 'TRUE'],
  ['soloConExistencia', ''],
  ['categoria', 'VACUNA'],
  ['pagina', '1'],
  ['tamanoPagina', '5'],
  ['otro', 'abc'],
] as const)('400 con %s marcado para %j', async (campo, valor) => {
  const { body } = await get(ruta)
    .query({ q: 'ab', [campo]: valor })
    .expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: expect.arrayContaining([expect.objectContaining({ campo })]),
  });
  expect(farmacia.buscarProductos).not.toHaveBeenCalled();
});
it('q de 101 caracteres da 400 DATOS_INVALIDOS sin llamar a M4', async () => {
  const { body } = await get(ruta)
    .query({ q: 'a'.repeat(101) })
    .expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: [{ campo: 'q', problema: 'Escriba como máximo 100 caracteres.' }],
  });
  expect(farmacia.buscarProductos).not.toHaveBeenCalled();
});
it('q con espacios alrededor que deja 100 caracteres pasa', async () => {
  await get(ruta)
    .query({ q: ' ' + 'a'.repeat(100) + ' ' })
    .expect(200, pagina);
  expect(farmacia.buscarProductos).toHaveBeenCalledWith({ q: 'a'.repeat(100) });
});
it.each([ruta + '?q=ab', detalle])('Exige sesión, rol y sede permitida en %s', async (url) => {
  await http().get(url).expect(401);
  expect((await get(url, 'VETERINARIO').expect(403)).body.codigoError).toBe('PROHIBIDO');
  for (const sede of [undefined, SEDE_2]) {
    const req = http().get(url).set('Authorization', caja.token());
    if (sede) req.set('X-Sede-Id', sede);
    expect((await req.expect(403)).body.codigoError).toBe('SEDE_NO_PERMITIDA');
  }
  expect(farmacia.buscarProductos).not.toHaveBeenCalled();
  expect(farmacia.obtenerProducto).not.toHaveBeenCalled();
});
it('OpenAPI publica las dos rutas, roles, cabeceras, ejemplos y errores', async () => {
  await http().get('/docs').expect(200);
  const { body } = await http().get('/docs-json').expect(200);
  for (const path of [ruta, ruta + '/{productoId}']) {
    const op = body.paths[path].get;
    expect(op.security).toContainEqual({ bearer: [] });
    expect(op.description).toMatch(/CAJERO.*ADMIN_CLINICA/);
    expect(op.parameters).toContainEqual(
      expect.objectContaining({ name: 'X-Sede-Id', required: true }),
    );
    expect(op.parameters).toContainEqual(expect.objectContaining({ name: 'X-Correlacion-Id' }));
    expect(op.responses[200].content['application/json'].example).toBeDefined();
    expect(op.responses[401].description).toContain('NO_AUTENTICADO');
    expect(op.responses[403].description).toMatch(/PROHIBIDO.*SEDE_NO_PERMITIDA/);
    expect(op.responses[424].description).toContain('FARMACIA_NO_DISPONIBLE');
    if (path === ruta) {
      expect(op.responses[400].description).toContain('DATOS_INVALIDOS');
      expect(op.parameters.find((p: { name: string }) => p.name === 'q').schema).toMatchObject({
        minLength: 2,
        maxLength: 100,
      });
      expect(
        op.parameters
          .filter((p: { in: string }) => p.in === 'query')
          .map((p: { name: string }) => p.name)
          .sort(),
      ).toEqual(['q', 'soloConExistencia']);
    } else expect(op.responses[404].description).toContain(error404.codigoError);
  }
});
