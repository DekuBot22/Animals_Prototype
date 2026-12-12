// Feature M2-012
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../src/domain/errors/mascota-no-encontrada.error';
import { HOSPITALIZACION_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/hospitalizacion.repository.port';
import { JAULA_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/jaula.repository.port';
import { JAULA_TARIFA_HISTORIAL_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/jaula-tarifa-historial.repository.port';
import { OCUPACION_JAULAS_PORT } from '../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import { TRAMO_HOSPITALIZACION_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import { PACIENTES_PORT } from '../../src/domain/ports/out/pacientes.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import { HospitalizacionesEnMemoria } from '../support/hospitalizaciones';
import { CAMPOS_JAULA, JaulasEnMemoria } from '../support/jaulas';
import { FICHA_PACIENTE, MASCOTA_ID, OTRA_MASCOTA_ID } from '../support/pacientes';
import {
  claimsBase,
  CLINICA_A,
  firmarToken,
  generarParRsa,
  SEDE_1,
  SEDE_2,
  USUARIO_1,
} from '../support/tokens';

const par = generarParRsa();
const entorno = { ...process.env };
const token = (extra = {}) =>
  `Bearer ${firmarToken(par, claimsBase({ roles: ['VETERINARIO'], sedes: [SEDE_1, SEDE_2], ...extra }))}`;
const veterinario = token();
const admin = token({ roles: ['ADMIN_CLINICA'] });
const ahora = new Date('2026-12-12T16:35:00Z');
const jaulas = new JaulasEnMemoria();
const memoria = new HospitalizacionesEnMemoria();
const obtenerFicha = jest.fn();
let app: NestExpressApplication;
let api: ReturnType<typeof request>;
let jaulaId: string;

beforeAll(async () => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    PLATAFORMA_BASE_URL: 'http://localhost:9',
    PACIENTES_BASE_URL: 'http://localhost:9',
  });
  delete process.env.PLATAFORMA_JWKS_URL;
  const { AppModule } = await import('../../src/app.module');
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({})
    .overrideProvider(JAULA_REPOSITORY)
    .useValue(jaulas)
    .overrideProvider(JAULA_TARIFA_HISTORIAL_REPOSITORY)
    .useValue(jaulas)
    .overrideProvider(TRANSACCION_PORT)
    .useValue(jaulas)
    .overrideProvider(HOSPITALIZACION_REPOSITORY)
    .useValue(memoria.hospitalizaciones)
    .overrideProvider(TRAMO_HOSPITALIZACION_REPOSITORY)
    .useValue(memoria.tramos)
    .overrideProvider(OCUPACION_JAULAS_PORT)
    .useValue(memoria)
    .overrideProvider(PACIENTES_PORT)
    .useValue({ obtenerFicha })
    .overrideProvider(RELOJ_HORARIOS)
    .useValue(() => ahora)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  configurarAplicacion(app);
  configurarSwagger(app, 'Agenda', '0.1.0');
  await app.listen(0, '127.0.0.1');
  api = request(app.getHttpServer());
});

afterAll(async () => {
  await app?.close();
  process.env = entorno;
});

beforeEach(async () => {
  jaulas.limpiar();
  memoria.limpiar();
  obtenerFicha.mockReset().mockImplementation(async (mascotaId: string) => ({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, mascotaId },
  }));
  jaulaId = (
    await jaulas.crear(CLINICA_A, SEDE_1, {
      ...CAMPOS_JAULA,
      codigo: 'G-03',
      tamanoMaximo: 'MEDIANO',
    })
  ).datos.jaulaId;
});

function ingreso(datos = {}, autorizacion = veterinario, sede: string | null = SEDE_1) {
  const req = api.post('/api/hospitalizaciones').set('Authorization', autorizacion);
  if (sede) req.set('X-Sede-Id', sede);
  return req.send({
    mascotaId: MASCOTA_ID,
    jaulaId,
    motivo: 'Observación',
    infeccioso: false,
    ...datos,
  });
}

it('Ingreso: Luna queda ACTIVA en G-03 a 80.000 por noche con hora del servidor y datos copiados', async () => {
  const atencionId = randomUUID();
  const { body } = await ingreso({
    atencionId,
    motivo: '  Observación  ',
    diagnosticoIngreso: ' ',
  }).expect(201);
  expect(body).toEqual({
    hospitalizacionId: expect.any(String),
    tramoId: expect.any(String),
    ingresoEn: '2026-12-12T11:35:00-05:00',
    version: 1,
  });
  expect(memoria.estancias.get(body.hospitalizacionId)).toMatchObject({
    clinicaId: CLINICA_A,
    sedeId: SEDE_1,
    mascotaId: MASCOTA_ID,
    mascotaNombre: 'Luna',
    especieNombre: 'Canino',
    alertas: FICHA_PACIENTE.mascota.alertas,
    tutorId: FICHA_PACIENTE.tutor.tutorId,
    tutorNombre: 'Ana Gómez',
    tutorTipoDocumento: 'CC',
    tutorNumeroDocumento: '10823',
    veterinarioId: USUARIO_1,
    veterinarioNombre: 'Ana Pérez',
    motivo: 'Observación',
    diagnosticoIngreso: null,
    atencionOrigenId: atencionId,
    estado: 'ACTIVA',
    ingresoEn: ahora,
    version: 1,
  });
  expect(memoria.tramosGuardados.get(body.tramoId)).toMatchObject({
    clinicaId: CLINICA_A,
    hospitalizacionId: body.hospitalizacionId,
    jaulaId,
    jaulaCodigo: 'G-03',
    area: 'GENERAL',
    tarifaNoche: '80000.00',
    categoriaImpuesto: 'GENERAL',
    desde: ahora,
    hasta: null,
  });
  expect(obtenerFicha).toHaveBeenCalledWith(MASCOTA_ID);
});

it('Infeccioso: rechaza una jaula general y admite aislamiento', async () => {
  const { body } = await ingreso({ infeccioso: true }).expect(409);
  expect(body).toMatchObject({
    codigoError: 'REQUIERE_AISLAMIENTO',
    mensaje: 'Un caso infeccioso solo va a jaulas de aislamiento.',
  });
  const aislamiento = await jaulas.crear(CLINICA_A, SEDE_1, {
    ...CAMPOS_JAULA,
    codigo: 'A-01',
    area: 'AISLAMIENTO',
  });
  await ingreso({ infeccioso: true, jaulaId: aislamiento.datos.jaulaId }).expect(201);
});

it('Jaula ocupada: dos veterinarios confirman G-03 y solo uno ingresa', async () => {
  const respuestas = await Promise.all([
    ingreso(),
    ingreso(
      { mascotaId: OTRA_MASCOTA_ID },
      token({ sub: randomUUID(), nombre: 'Otro veterinario' }),
    ),
  ]);
  expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(respuestas.find((r) => r.status === 409)?.body).toMatchObject({
    codigoError: 'JAULA_OCUPADA',
    mensaje: 'La jaula tiene un paciente.',
  });
  expect(memoria.estancias.size).toBe(1);
  expect(memoria.tramosGuardados.size).toBe(1);
  const { body } = await api
    .get('/api/jaulas')
    .set('Authorization', veterinario)
    .set('X-Sede-Id', SEDE_1)
    .query({ soloDisponibles: true })
    .expect(200);
  expect(body.items).toEqual([]);
});

it('Tamaño: rechaza perro gigante en jaula mediana', async () => {
  obtenerFicha.mockResolvedValue({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, tamano: 'GIGANTE' },
  });
  expect((await ingreso().expect(409)).body).toMatchObject({
    codigoError: 'TAMANO_NO_COMPATIBLE',
    mensaje: 'El tamaño de la mascota supera el máximo de la jaula.',
  });
});

it('Ya hospitalizada: Luna no puede ingresar a otra jaula', async () => {
  await ingreso().expect(201);
  const otra = await jaulas.crear(CLINICA_A, SEDE_1, CAMPOS_JAULA);
  expect((await ingreso({ jaulaId: otra.datos.jaulaId }).expect(409)).body).toMatchObject({
    codigoError: 'MASCOTA_YA_HOSPITALIZADA',
    mensaje: 'La mascota ya tiene una hospitalización activa.',
  });
});

it('Tutor congelado: un cambio posterior en M1 conserva la copia original', async () => {
  const { body } = await ingreso().expect(201);
  const tutorNuevo = {
    ...FICHA_PACIENTE.tutor,
    tutorId: randomUUID(),
    nombre: 'Nuevo tutor',
    numeroDocumento: '999',
  };
  obtenerFicha.mockResolvedValue({ ...FICHA_PACIENTE, tutor: tutorNuevo });
  expect((await obtenerFicha(MASCOTA_ID)).tutor).toEqual(tutorNuevo);
  expect(memoria.estancias.get(body.hospitalizacionId)).toMatchObject({
    tutorId: FICHA_PACIENTE.tutor.tutorId,
    tutorNombre: 'Ana Gómez',
    tutorTipoDocumento: 'CC',
    tutorNumeroDocumento: '10823',
  });
});

it('Tarifa congelada: editar la tarifa de la jaula conserva el precio y la categoría del tramo', async () => {
  const { body } = await ingreso().expect(201);
  await api
    .put(`/admin/jaulas/${jaulaId}`)
    .set('Authorization', admin)
    .send({
      ...CAMPOS_JAULA,
      codigo: 'G-03',
      tamanoMaximo: 'MEDIANO',
      version: 1,
      tarifaNoche: '91000.00',
      categoriaImpuesto: 'EXENTO',
    })
    .expect(200);
  expect((await jaulas.buscar(CLINICA_A, jaulaId))?.datos).toMatchObject({
    tarifaNoche: '91000.00',
    categoriaImpuesto: 'EXENTO',
  });
  expect(memoria.tramosGuardados.get(body.tramoId)).toMatchObject({
    tarifaNoche: '80000.00',
    categoriaImpuesto: 'GENERAL',
  });
});

it.each([
  ['FUERA_DE_SERVICIO', 409, 'JAULA_FUERA_DE_SERVICIO', 'La jaula está fuera de servicio.'],
  ['ARCHIVADA', 404, 'JAULA_NO_ENCONTRADA', 'La jaula no existe en la sede o está archivada.'],
])('Estado %s rechaza el ingreso', async (estado, http, codigoError, mensaje) => {
  await api
    .patch(`/admin/jaulas/${jaulaId}/estado`)
    .set('Authorization', admin)
    .send({ estado, version: 1 })
    .expect(200);
  expect((await ingreso().expect(http)).body).toMatchObject({ codigoError, mensaje });
});

it('Jaula de otra sede incluida en el token responde 404', async () => {
  const otra = await jaulas.crear(CLINICA_A, SEDE_2, CAMPOS_JAULA);
  expect((await ingreso({ jaulaId: otra.datos.jaulaId }).expect(404)).body).toMatchObject({
    codigoError: 'JAULA_NO_ENCONTRADA',
    mensaje: 'La jaula no existe en la sede o está archivada.',
  });
});

it('Mascota fallecida responde 409', async () => {
  obtenerFicha.mockResolvedValue({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, estado: 'FALLECIDA' },
  });
  expect((await ingreso().expect(409)).body).toMatchObject({
    codigoError: 'MASCOTA_FALLECIDA',
    mensaje: 'La mascota está registrada como fallecida.',
  });
});

it.each([
  [
    'mascota inexistente',
    new MascotaNoEncontradaError(),
    404,
    'MASCOTA_NO_ENCONTRADA',
    'La mascota no existe en la clínica.',
  ],
  [
    'dependencia caída',
    new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
    424,
    'PACIENTES_NO_DISPONIBLE',
    'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.',
  ],
])(
  'Error de M1 (%s) conserva el contrato HTTP',
  async (_nombre, error, http, codigoError, mensaje) => {
    obtenerFicha.mockRejectedValue(error);
    expect((await ingreso().expect(http)).body).toMatchObject({ codigoError, mensaje });
  },
);

it('Solo VETERINARIO y con sede activa', async () => {
  expect((await ingreso({}, admin).expect(403)).body.codigoError).toBe('PROHIBIDO');
  expect((await ingreso({}, veterinario, null).expect(403)).body.codigoError).toBe(
    'SEDE_NO_PERMITIDA',
  );
  expect(obtenerFicha).not.toHaveBeenCalled();
});

it.each([
  ['hora enviada', { ingresoEn: '2026-12-12T11:35:00-05:00' }],
  ['carácter nulo', { motivo: 'a\u0000b' }],
])('Entrada inválida (%s) falla antes de consultar M1', async (_nombre, datos) => {
  expect((await ingreso(datos).expect(400)).body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    mensaje: 'Uno o más datos no cumplen las reglas; revise los campos marcados.',
  });
  expect(obtenerFicha).not.toHaveBeenCalled();
});

it('OpenAPI publica rol, sede, ejemplos y errores', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  const operacion = body.paths['/api/hospitalizaciones'].post;
  expect(operacion.description).toContain('VETERINARIO');
  expect(operacion.parameters).toContainEqual(
    expect.objectContaining({ name: 'X-Sede-Id', required: true }),
  );
  expect(operacion.responses[201].content['application/json'].schema.example).toMatchObject({
    version: 1,
  });
  expect(Object.keys(operacion.responses).sort()).toEqual([
    '201',
    '400',
    '401',
    '403',
    '404',
    '409',
    '424',
  ]);
});
