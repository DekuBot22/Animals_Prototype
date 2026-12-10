// Feature M2-003
// Feature M2-004
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../src/domain/errors/mascota-no-encontrada.error';
import { PACIENTES_PORT, type PacientesPort } from '../../src/domain/ports/out/pacientes.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import {
  CORRELACION,
  FICHA_PACIENTE,
  MASCOTA_ID,
  PAGINA_PACIENTES,
  SERVICIO_AGENDA,
  SERVICIO_ID,
  SERVICIO_M1,
  SIN_PACIENTES,
} from '../support/pacientes';
import { claimsBase, firmarToken, generarParRsa } from '../support/tokens';

const BUSQUEDA = '/api/pacientes/mascotas';
const FICHA = BUSQUEDA + '/' + MASCOTA_ID;
const CATALOGO = '/api/pacientes/servicios';
const LISTA_SERVICIOS = { items: [{ servicioId: SERVICIO_ID, ...SERVICIO_AGENDA }] };

const par = generarParRsa();
const entorno = { ...process.env };
const tokenDe = (rol: string) =>
  'Bearer ' + firmarToken(par, claimsBase({ roles: [rol], sedes: [] }));
const recepcion = tokenDe('RECEPCIONISTA');

const pacientes: jest.Mocked<PacientesPort> = {
  buscarMascotas: jest.fn(),
  obtenerFicha: jest.fn(),
  obtenerTutor: jest.fn(),
  listarServicios: jest.fn(),
  obtenerServicio: jest.fn(),
};

let app: NestExpressApplication;
let api: ReturnType<typeof request>;

beforeAll(async () => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    PLATAFORMA_BASE_URL: 'http://plataforma.test',
    PACIENTES_BASE_URL: 'http://pacientes.test',
  });
  delete process.env.PLATAFORMA_JWKS_URL;
  const { AppModule } = await import('../../src/app.module');
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({})
    .overrideProvider(PACIENTES_PORT)
    .useValue(pacientes)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  configurarAplicacion(app);
  configurarSwagger(app, 'Agenda', '0.1.0');
  await app.listen(0, '127.0.0.1');
  api = request(app.getHttpServer());
});

afterAll(async () => {
  if (app) await app.close();
  process.env = entorno;
});

beforeEach(() => {
  jest.resetAllMocks();
  pacientes.buscarMascotas.mockResolvedValue(PAGINA_PACIENTES);
  pacientes.obtenerFicha.mockResolvedValue(FICHA_PACIENTE);
  pacientes.listarServicios.mockResolvedValue({ items: [SERVICIO_M1] });
});

it.each(['RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA'])(
  'permite consultar pacientes sin sede a %s',
  async (rol) => {
    const token = tokenDe(rol);
    await api
      .get(BUSQUEDA)
      .query({ q: 'lun' })
      .set('Authorization', token)
      .expect(200, PAGINA_PACIENTES);
    await api.get(FICHA).set('Authorization', token).expect(200, FICHA_PACIENTE);
  },
);

it.each(['RECEPCIONISTA', 'ADMIN_CLINICA'])(
  'permite consultar el catálogo sin sede a %s',
  async (rol) => {
    await api.get(CATALOGO).set('Authorization', tokenDe(rol)).expect(200, LISTA_SERVICIOS);
    expect(pacientes.listarServicios).toHaveBeenCalledWith({ agendable: true, q: undefined });
  },
);

it('devuelve el catálogo paginado sin los precios enviados por M1', async () => {
  const paginacion = { pagina: 2, tamanoPagina: 10, total: 11 };
  pacientes.listarServicios.mockResolvedValueOnce({ items: [SERVICIO_M1], ...paginacion });
  await api
    .get(CATALOGO)
    .set('Authorization', recepcion)
    .expect(200, { ...LISTA_SERVICIOS, ...paginacion });
});

it.each(['CAJERO', 'AUX_FARMACIA', 'SUPERADMIN'])('rechaza %s en las tres rutas', async (rol) => {
  const token = tokenDe(rol);
  for (const ruta of [BUSQUEDA + '?q=lun', FICHA, CATALOGO]) {
    const { body } = await api.get(ruta).set('Authorization', token).expect(403);
    expect(body.codigoError).toBe('PROHIBIDO');
  }
  expect(pacientes.buscarMascotas).not.toHaveBeenCalled();
  expect(pacientes.obtenerFicha).not.toHaveBeenCalled();
  expect(pacientes.listarServicios).not.toHaveBeenCalled();
});

it('rechaza veterinario en el catálogo aunque pueda consultar pacientes', async () => {
  await api.get(CATALOGO).set('Authorization', tokenDe('VETERINARIO')).expect(403);
  expect(pacientes.listarServicios).not.toHaveBeenCalled();
});

it.each([BUSQUEDA + '?q=lun', FICHA, CATALOGO])('requiere un token en %s', async (ruta) => {
  const { body } = await api.get(ruta).expect(401);
  expect(body.codigoError).toBe('NO_AUTENTICADO');
});

it.each(['a', '', ' a ', undefined])(
  'rechaza q=%s con 400 DATOS_INVALIDOS antes de consultar M1',
  async (q) => {
    const peticion = api.get(BUSQUEDA).set('Authorization', recepcion);
    if (q !== undefined) peticion.query({ q });
    const { body } = await peticion.expect(400);
    expect(body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      mensaje: 'Uno o más datos no cumplen las reglas; revise los campos marcados.',
      detalles: [expect.objectContaining({ campo: 'q' })],
    });
    expect(pacientes.buscarMascotas).not.toHaveBeenCalled();
  },
);

it('reenvía la búsqueda paginada y los filtros del catálogo al puerto', async () => {
  await api
    .get(BUSQUEDA)
    .query({ q: ' lun ', pagina: 2, tamanoPagina: 10 })
    .set('Authorization', recepcion)
    .expect(200);
  expect(pacientes.buscarMascotas).toHaveBeenCalledWith({ q: 'lun', pagina: 2, tamanoPagina: 10 });
  await api
    .get(CATALOGO)
    .query({ agendable: 'false', q: ' vacuna ' })
    .set('Authorization', recepcion)
    .expect(200);
  expect(pacientes.listarServicios).toHaveBeenCalledWith({ agendable: false, q: 'vacuna' });
});

it('rechaza paginación o agendable inválidos antes de consultar M1', async () => {
  await api
    .get(BUSQUEDA)
    .query({ q: 'lun', tamanoPagina: 101 })
    .set('Authorization', recepcion)
    .expect(400);
  await api.get(CATALOGO).query({ agendable: '0' }).set('Authorization', recepcion).expect(400);
  expect(pacientes.buscarMascotas).not.toHaveBeenCalled();
  expect(pacientes.listarServicios).not.toHaveBeenCalled();
});

it('rechaza q con 101 caracteres en el catálogo antes de consultar M1', async () => {
  const { body } = await api
    .get(CATALOGO)
    .query({ q: 'x'.repeat(101) })
    .set('Authorization', recepcion)
    .expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: [expect.objectContaining({ campo: 'q' })],
  });
  expect(pacientes.listarServicios).not.toHaveBeenCalled();
});

it('devuelve 404 MASCOTA_NO_ENCONTRADA para abc sin llamar al puerto', async () => {
  const { body } = await api
    .get(BUSQUEDA + '/abc')
    .set('Authorization', recepcion)
    .expect(404);
  expect(body).toMatchObject({
    codigoError: 'MASCOTA_NO_ENCONTRADA',
    mensaje: 'La mascota no existe en la clínica.',
  });
  expect(pacientes.obtenerFicha).not.toHaveBeenCalled();
});

it('devuelve el 404 de la ficha como ErrorApi', async () => {
  pacientes.obtenerFicha.mockRejectedValueOnce(new MascotaNoEncontradaError());
  const { body } = await api
    .get(FICHA)
    .set('Authorization', recepcion)
    .set('X-Correlacion-Id', CORRELACION)
    .expect(404);
  expect(body).toEqual({
    codigoError: 'MASCOTA_NO_ENCONTRADA',
    mensaje: 'La mascota no existe en la clínica.',
    ruta: FICHA,
    fecha: expect.any(String),
    correlacionId: CORRELACION,
  });
  expect(pacientes.obtenerFicha).toHaveBeenCalledWith(MASCOTA_ID);
});

it.each([BUSQUEDA, FICHA, CATALOGO])('devuelve el 424 de %s como ErrorApi', async (ruta) => {
  const fallo = new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE');
  pacientes.buscarMascotas.mockRejectedValueOnce(fallo);
  pacientes.obtenerFicha.mockRejectedValueOnce(fallo);
  pacientes.listarServicios.mockRejectedValueOnce(fallo);
  const consulta = ruta === BUSQUEDA ? { q: 'lun' } : {};
  const { body } = await api
    .get(ruta)
    .query(consulta)
    .set('Authorization', recepcion)
    .set('X-Correlacion-Id', CORRELACION)
    .expect(424)
    .expect('X-Correlacion-Id', CORRELACION);
  expect(body).toEqual({
    codigoError: SIN_PACIENTES.codigo,
    mensaje: SIN_PACIENTES.message,
    ruta,
    fecha: expect.any(String),
    correlacionId: CORRELACION,
  });
});

it('OpenAPI publica roles, token, correlación, ejemplos y errores de las tres consultas', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  const fichas = [
    {
      ruta: BUSQUEDA,
      errores: ['400', '401', '403', '424'],
      roles: 'RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA',
    },
    {
      ruta: BUSQUEDA + '/{mascotaId}',
      errores: ['401', '403', '404', '424'],
      roles: 'RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA',
    },
    {
      ruta: CATALOGO,
      errores: ['400', '401', '403', '424'],
      roles: 'RECEPCIONISTA, ADMIN_CLINICA',
    },
  ];
  for (const { ruta, errores, roles } of fichas) {
    expect(body.paths[ruta].get).toMatchObject({
      description: expect.stringContaining(roles),
      security: [{ bearer: [] }],
      parameters: expect.arrayContaining([
        expect.objectContaining({ name: 'X-Correlacion-Id', in: 'header' }),
      ]),
      responses: {
        '200': { content: { 'application/json': { example: expect.any(Object) } } },
        ...Object.fromEntries(
          errores.map((estado) => [estado, { description: expect.any(String) }]),
        ),
      },
    });
  }
});
