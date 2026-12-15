// Feature M3-009
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { TutorNoEncontradoError } from '../../src/domain/errors/tutor-no-encontrado.error';
import { PACIENTES_PORT } from '../../src/domain/ports/out/pacientes.port';
import { appConsultas } from '../support/app-consultas';
import { pacientesSimulados, tutor } from '../support/pacientes';

const pacientes = pacientesSimulados();
const ruta = '/api/pacientes/tutores/';
const detalle = ruta + tutor.tutorId;
let facturas: Awaited<ReturnType<typeof appConsultas>>;
beforeAll(async () => {
  facturas = await appConsultas(PACIENTES_PORT, pacientes);
}, 60000);
afterAll(async () => {
  await facturas?.app.close();
});
beforeEach(() => {
  jest.clearAllMocks();
});
const http = () => request(facturas.app.getHttpServer());
const get = (url = detalle, rol = 'CAJERO') =>
  http().get(url).set('Authorization', facturas.token(rol));
const error404 = {
  codigoError: 'TUTOR_NO_ENCONTRADO',
  mensaje: 'El tutor no existe en la clínica.',
};

it('Datos', async () => {
  await get().expect(200, tutor);
  expect(pacientes.obtenerTutor).toHaveBeenCalledWith(tutor.tutorId);
});
it('ADMIN_CLINICA sin X-Sede-Id', async () => {
  await get(detalle, 'ADMIN_CLINICA').expect(200, tutor);
});
it('No existe', async () => {
  pacientes.obtenerTutor.mockRejectedValueOnce(new TutorNoEncontradoError());
  expect((await get().expect(404)).body).toMatchObject({
    ...error404,
    ruta: detalle,
    correlacionId: expect.any(String),
  });
});
it('M1 caído', async () => {
  pacientes.obtenerTutor.mockRejectedValueOnce(
    new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
  );
  const { body } = await get().expect(424);
  expect(body).toMatchObject({
    codigoError: 'PACIENTES_NO_DISPONIBLE',
    mensaje: 'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.',
  });
  expect(body).not.toHaveProperty('tutorId');
  await get().expect(200, tutor);
});
it('Id inválido sin llamar a M1', async () => {
  expect((await get(ruta + 'invalido').expect(404)).body).toMatchObject(error404);
  expect(pacientes.obtenerTutor).not.toHaveBeenCalled();
});
it('Exige sesión y rechaza VETERINARIO', async () => {
  await http().get(detalle).expect(401);
  expect((await get(detalle, 'VETERINARIO').expect(403)).body.codigoError).toBe('PROHIBIDO');
  expect(pacientes.obtenerTutor).not.toHaveBeenCalled();
});
it('OpenAPI publica roles, cabeceras, ejemplo y errores sin exigir sede', async () => {
  await http().get('/docs').expect(200);
  const { body } = await http().get('/docs-json').expect(200);
  const op = body.paths[ruta + '{tutorId}'].get;
  expect(op.security).toContainEqual({ bearer: [] });
  expect(op.description).toMatch(/CAJERO.*ADMIN_CLINICA/);
  expect(op.parameters).not.toContainEqual(expect.objectContaining({ name: 'X-Sede-Id' }));
  expect(op.parameters).toContainEqual(expect.objectContaining({ name: 'X-Correlacion-Id' }));
  expect(op.responses[200].content['application/json'].example).toBeDefined();
  expect(op.responses[401].description).toContain('NO_AUTENTICADO');
  expect(op.responses[403].description).toContain('PROHIBIDO');
  expect(op.responses[404].description).toContain(error404.codigoError);
  expect(op.responses[424].description).toContain('PACIENTES_NO_DISPONIBLE');
});
