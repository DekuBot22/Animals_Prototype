// Feature M2-014
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../src/domain/errors/mascota-no-encontrada.error';
import { abrirTramo } from '../../src/domain/model/hospitalizacion/tramo';
import { CONSULTA_HOSPITALIZACION_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import { JAULA_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/jaula.repository.port';
import { OCUPACION_JAULAS_PORT } from '../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import { TRAMO_HOSPITALIZACION_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import { TRASLADO_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/traslado.repository.port';
import { PACIENTES_PORT } from '../../src/domain/ports/out/pacientes.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import { CAMPOS_JAULA, JaulasEnMemoria, OTRA_CLINICA } from '../support/jaulas';
import { FICHA_PACIENTE } from '../support/pacientes';
import {
  AHORA_TABLERO,
  ESTANCIA_ID,
  INGRESO_EN,
  TRAMO_TABLERO,
} from '../support/tablero-hospitalizacion';
import {
  claimsBase,
  CLINICA_A,
  firmarToken,
  generarParRsa,
  SEDE_1,
  SEDE_2,
  USUARIO_1,
} from '../support/tokens';
import { TrasladosEnMemoria } from '../support/traslados';

const RUTA = '/api/hospitalizaciones/' + ESTANCIA_ID;
const par = generarParRsa();
const entorno = { ...process.env };
const token = (extra: Parameters<typeof claimsBase>[0] = {}) =>
  'Bearer ' +
  firmarToken(par, claimsBase({ roles: ['VETERINARIO'], sedes: [SEDE_1, SEDE_2], ...extra }));
const jaulas = new JaulasEnMemoria();
const memoria = new TrasladosEnMemoria();
const obtenerFicha = jest.fn();
let app: NestExpressApplication;
let api: ReturnType<typeof request>;
let origen: string;
let destino: string;
let ahora: Date;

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
    .overrideProvider(TRANSACCION_PORT)
    .useValue(jaulas)
    .overrideProvider(OCUPACION_JAULAS_PORT)
    .useValue(memoria)
    .overrideProvider(TRASLADO_REPOSITORY)
    .useValue(memoria)
    .overrideProvider(TRAMO_HOSPITALIZACION_REPOSITORY)
    .useValue(memoria.escritura)
    .overrideProvider(CONSULTA_HOSPITALIZACION_REPOSITORY)
    .useValue(memoria.consultas)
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
  ahora = AHORA_TABLERO;
  obtenerFicha.mockReset().mockResolvedValue(FICHA_PACIENTE);
  const g03 = await jaulas.crear(CLINICA_A, SEDE_1, { ...CAMPOS_JAULA, codigo: 'G-03' });
  origen = g03.datos.jaulaId;
  memoria.sembrar(TRAMO_TABLERO.tramoId, abrirTramo(ESTANCIA_ID, g03, INGRESO_EN));
  destino = (
    await jaulas.crear(CLINICA_A, SEDE_1, {
      ...CAMPOS_JAULA,
      codigo: 'UCI-01',
      area: 'UCI',
      tarifaNoche: '150000.00',
      categoriaImpuesto: 'EXENTO',
    })
  ).datos.jaulaId;
});

function trasladar(
  datos: Record<string, unknown> = {},
  {
    sede = SEDE_1,
    auth = token(),
    id = ESTANCIA_ID,
  }: { sede?: string | null; auth?: string | null; id?: string } = {},
) {
  const peticion = api.post('/api/hospitalizaciones/' + id + '/traslados');
  if (sede) peticion.set('X-Sede-Id', sede);
  if (auth) peticion.set('Authorization', auth);
  return peticion.send({
    jaulaId: destino,
    motivo: '  Cuidados intensivos  ',
    version: 1,
    ...datos,
  });
}

it('Traslado: cierra G-03 y abre UCI-01 con tarifa y categoría vigentes, motivo y versión', async () => {
  const { body } = await trasladar().expect(201);
  expect(body).toEqual({
    tramoId: expect.any(String),
    desde: '2026-11-30T00:10:00-05:00',
    version: 2,
  });
  const detalle = await api.get(RUTA).set('Authorization', token()).expect(200);
  expect(detalle.body.version).toBe(2);
  expect(detalle.body.tramos).toMatchObject([
    {
      jaulaCodigo: 'G-03',
      desde: '2026-11-29T23:50:00-05:00',
      hasta: body.desde,
      tarifaNoche: '80000.00',
    },
    {
      tramoId: body.tramoId,
      jaulaCodigo: 'UCI-01',
      desde: body.desde,
      hasta: null,
      tarifaNoche: '150000.00',
      categoriaImpuesto: 'EXENTO',
      motivoTraslado: 'Cuidados intensivos',
    },
  ]);
});

it('SC-001: varios traslados dejan exactamente un tramo abierto y los periodos son contiguos', async () => {
  await trasladar().expect(201);
  ahora = new Date('2026-11-30T06:10:00Z');
  await trasladar({ jaulaId: origen, version: 2 }).expect(201);
  const tramos = [...memoria.tramos.values()];
  expect(tramos).toHaveLength(3);
  expect(tramos.filter(({ hasta }) => hasta === null)).toHaveLength(1);
  expect(tramos.slice(0, -1).map(({ hasta }) => hasta)).toEqual(
    tramos.slice(1).map(({ desde }) => desde),
  );
});

it('Pasa a infeccioso: rechaza el área general y permite aislamiento', async () => {
  const general = await jaulas.crear(CLINICA_A, SEDE_1, { ...CAMPOS_JAULA, codigo: 'G-04' });
  const rechazo = await trasladar({ jaulaId: general.datos.jaulaId, infeccioso: true }).expect(409);
  expect(rechazo.body).toMatchObject({
    codigoError: 'REQUIERE_AISLAMIENTO',
    mensaje: 'Un caso infeccioso solo va a jaulas de aislamiento.',
  });
  expect(memoria.estancia.infeccioso).toBe(false);
  const aislamiento = await jaulas.crear(CLINICA_A, SEDE_1, {
    ...CAMPOS_JAULA,
    codigo: 'A-01',
    area: 'AISLAMIENTO',
  });
  await trasladar({ jaulaId: aislamiento.datos.jaulaId, infeccioso: true }).expect(201);
  expect(memoria.estancia.infeccioso).toBe(true);
});

it('Misma jaula: se rechaza antes de consultar la ocupación', async () => {
  const { body } = await trasladar({ jaulaId: origen }).expect(409);
  expect(body).toMatchObject({
    codigoError: 'MISMA_JAULA',
    mensaje: 'El paciente ya está en esa jaula.',
  });
});

it('Con alta: la estancia cerrada devuelve 409 con M1 caído y antes de comparar la versión', async () => {
  memoria.estancia.estado = 'CERRADA';
  obtenerFicha.mockRejectedValue(new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'));
  const { body } = await trasladar({ version: 9 }).expect(409);
  expect(body).toMatchObject({
    codigoError: 'HOSPITALIZACION_CERRADA',
    mensaje: 'La hospitalización ya tiene alta.',
  });
  expect(obtenerFicha).not.toHaveBeenCalled();
});

it.each([['ADMIN_CLINICA'], ['RECEPCIONISTA'], ['CAJERO'], ['AUX_FARMACIA'], ['SUPERADMIN']])(
  'El rol %s recibe PROHIBIDO',
  async (rol) => {
    const { body } = await trasladar({}, { auth: token({ roles: [rol] }) }).expect(403);
    expect(body.codigoError).toBe('PROHIBIDO');
  },
);

it('Sin token recibe NO_AUTENTICADO', async () => {
  const { body } = await trasladar({}, { auth: null }).expect(401);
  expect(body.codigoError).toBe('NO_AUTENTICADO');
});

it.each([null, randomUUID()])(
  'Sede ausente o fuera del token (%s) recibe SEDE_NO_PERMITIDA',
  async (sede) => {
    const { body } = await trasladar({}, { sede }).expect(403);
    expect(body.codigoError).toBe('SEDE_NO_PERMITIDA');
  },
);

it.each([
  ['de otra sede', { sede: SEDE_2 }],
  ['inexistente', { id: randomUUID() }],
  ['de otra clínica', { auth: token({ clinicaId: OTRA_CLINICA }) }],
] as const)('Estancia %s recibe 404 sin llamar a M1', async (_caso, opciones) => {
  const { body } = await trasladar({}, opciones).expect(404);
  expect(body.codigoError).toBe('HOSPITALIZACION_NO_ENCONTRADA');
  expect(obtenerFicha).not.toHaveBeenCalled();
});

it.each(['otra sede', 'archivada', 'inexistente'])(
  'Jaula %s recibe JAULA_NO_ENCONTRADA',
  async (caso) => {
    if (caso === 'otra sede') {
      destino = (await jaulas.crear(CLINICA_A, SEDE_2, CAMPOS_JAULA)).datos.jaulaId;
    } else if (caso === 'archivada') {
      const jaula = (await jaulas.buscar(CLINICA_A, destino))!;
      await jaulas.ejecutar((tx) =>
        jaulas.guardar(jaula.cambiarEstado('ARCHIVADA', 1, false), 1, USUARIO_1, tx),
      );
    } else {
      destino = randomUUID();
    }
    const { body } = await trasladar().expect(404);
    expect(body.codigoError).toBe('JAULA_NO_ENCONTRADA');
  },
);

it('Rechaza la jaula fuera de servicio', async () => {
  const jaula = (await jaulas.buscar(CLINICA_A, destino))!;
  await jaulas.ejecutar((tx) =>
    jaulas.guardar(jaula.cambiarEstado('FUERA_DE_SERVICIO', 1, false), 1, USUARIO_1, tx),
  );
  const { body } = await trasladar().expect(409);
  expect(body.codigoError).toBe('JAULA_FUERA_DE_SERVICIO');
});

it('Rechaza la jaula ocupada', async () => {
  const jaula = (await jaulas.buscar(CLINICA_A, destino))!;
  memoria.tramos.set(randomUUID(), abrirTramo(randomUUID(), jaula, INGRESO_EN));
  const { body } = await trasladar().expect(409);
  expect(body.codigoError).toBe('JAULA_OCUPADA');
});

it('Rechaza una jaula de tamaño insuficiente', async () => {
  obtenerFicha.mockResolvedValue({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, tamano: 'GIGANTE' },
  });
  const { body } = await trasladar().expect(409);
  expect(body.codigoError).toBe('TAMANO_NO_COMPATIBLE');
});

it.each([
  [404, new MascotaNoEncontradaError()],
  [424, new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE')],
] as const)('Propaga de M1 el estado %i y el mensaje de negocio', async (status, error) => {
  obtenerFicha.mockRejectedValue(error);
  const { body } = await trasladar().expect(status);
  expect(body).toMatchObject({ codigoError: error.codigo, mensaje: error.message });
});

it.each([
  ['jaulaId', 'x'],
  ['jaulaId', undefined],
  ['motivo', undefined],
  ['motivo', '  '],
  ['motivo', 'x'.repeat(501)],
  ['motivo', 'x\u0000y'],
  ['motivo', 42],
  ['infeccioso', 'false'],
  ['infeccioso', null],
  ['version', undefined],
  ['version', 0],
  ['version', 1.2],
  ['version', '1'],
  ['desde', '2026-11-30T00:10:00-05:00'],
])('Rechaza el valor inválido del campo %s', async (campo, valor) => {
  const { body } = await trasladar({ [campo]: valor }).expect(400);
  expect(body.codigoError).toBe('DATOS_INVALIDOS');
  expect(body.detalles).toEqual(expect.arrayContaining([expect.objectContaining({ campo })]));
});

it('Rechaza un identificador de estancia inválido', async () => {
  const { body } = await trasladar({}, { id: 'invalido' }).expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: [{ campo: 'hospitalizacionId' }],
  });
});

it('Un caso infeccioso no vuelve a no infeccioso aunque el destino esté ocupado', async () => {
  memoria.estancia.infeccioso = true;
  const jaula = (await jaulas.buscar(CLINICA_A, destino))!;
  memoria.tramos.set(randomUUID(), abrirTramo(randomUUID(), jaula, INGRESO_EN));
  const listarOcupadas = jest.spyOn(memoria, 'listarOcupadas');
  try {
    const { body } = await trasladar({ infeccioso: false }).expect(400);
    expect(body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [
        { campo: 'infeccioso', problema: 'Un caso infeccioso no vuelve a no infeccioso.' },
      ],
    });
    expect(listarOcupadas).not.toHaveBeenCalled();
    expect(memoria.estancia.infeccioso).toBe(true);
  } finally {
    listarOcupadas.mockRestore();
  }
});

it('La versión obsoleta da VERSION_EN_CONFLICTO incluso si la jaula no existe', async () => {
  const { body } = await trasladar({ jaulaId: randomUUID(), version: 2 }).expect(409);
  expect(body.codigoError).toBe('VERSION_EN_CONFLICTO');
});

it.each([INGRESO_EN, new Date('2026-11-30T04:00:00Z')])(
  'Reloj igual o anterior al inicio (%s) da 409',
  async (instante) => {
    ahora = instante;
    const { body } = await trasladar().expect(409);
    expect(body.codigoError).toBe('VERSION_EN_CONFLICTO');
    expect(memoria.tramos.size).toBe(1);
  },
);

it('OpenAPI documenta rol, sede, parámetros, ejemplos y errores del traslado', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  const post = body.paths['/api/hospitalizaciones/{hospitalizacionId}/traslados'].post;
  expect(post.description).toContain('VETERINARIO');
  expect(post.parameters).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'X-Sede-Id', in: 'header', required: true }),
      expect.objectContaining({ name: 'hospitalizacionId', in: 'path', required: true }),
    ]),
  );
  expect(body.components.schemas.TrasladarDeJaulaDto.required.sort()).toEqual([
    'jaulaId',
    'motivo',
    'version',
  ]);
  expect(post.responses['201'].content['application/json'].schema.example).toMatchObject({
    tramoId: expect.any(String),
    desde: '2026-12-12T11:35:00-05:00',
    version: 2,
  });
  expect(Object.keys(post.responses).sort()).toEqual([
    '201',
    '400',
    '401',
    '403',
    '404',
    '409',
    '424',
  ]);
  expect(post.responses['409'].description).toContain('VERSION_EN_CONFLICTO');
  expect(post.responses['424'].description).toContain('PACIENTES_NO_DISPONIBLE');
});
