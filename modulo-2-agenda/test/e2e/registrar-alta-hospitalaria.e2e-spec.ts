// Feature M2-015
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { abrirTramo } from '../../src/domain/model/hospitalizacion/tramo';
import {
  ALTA_REPOSITORY,
  type AltaRepositoryPort,
} from '../../src/domain/ports/out/hospitalizacion/alta.repository.port';
import { CONSULTA_HOSPITALIZACION_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import { JAULA_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/jaula.repository.port';
import { OCUPACION_JAULAS_PORT } from '../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import { TRAMO_HOSPITALIZACION_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import { TRASLADO_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/traslado.repository.port';
import { OUTBOX_PORT } from '../../src/domain/ports/out/outbox.port';
import { PACIENTES_PORT } from '../../src/domain/ports/out/pacientes.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import {
  AHORA_ALTA,
  CORRELACION_ALTA,
  INGRESO_ALTA,
  TRAMO_ALTA,
} from '../support/alta-hospitalaria';
import { CAMPOS_JAULA, JaulasEnMemoria, OTRA_CLINICA } from '../support/jaulas';
import { FICHA_PACIENTE } from '../support/pacientes';
import { ESTANCIA_ID } from '../support/tablero-hospitalizacion';
import {
  claimsBase,
  CLINICA_A,
  firmarToken,
  generarParRsa,
  SEDE_1,
  SEDE_2,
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
const altas: AltaRepositoryPort = {
  async leerLiquidacion({ clinicaId, hospitalizacionId }) {
    const detalle = await memoria.consultas.detalle(clinicaId, hospitalizacionId);
    if (!detalle) throw new Error('Estancia ausente');
    return detalle;
  },
  async cerrar(_clave, { altaEn, motivoAlta, indicacionesAlta }) {
    memoria.estancia = {
      ...memoria.estancia,
      estado: 'CERRADA',
      altaEn,
      motivoAlta,
      indicacionesAlta,
      version: memoria.estancia.version + 1,
    };
  },
};
const agregar = jest.fn().mockResolvedValue(undefined);
let app: NestExpressApplication;
let api: ReturnType<typeof request>;
let ahora: Date;
let origen: string;
let destino: string;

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
    .overrideProvider(ALTA_REPOSITORY)
    .useValue(altas)
    .overrideProvider(TRASLADO_REPOSITORY)
    .useValue(memoria)
    .overrideProvider(CONSULTA_HOSPITALIZACION_REPOSITORY)
    .useValue(memoria.consultas)
    .overrideProvider(TRAMO_HOSPITALIZACION_REPOSITORY)
    .useValue(memoria.escritura)
    .overrideProvider(JAULA_REPOSITORY)
    .useValue(jaulas)
    .overrideProvider(OCUPACION_JAULAS_PORT)
    .useValue(memoria)
    .overrideProvider(TRANSACCION_PORT)
    .useValue(jaulas)
    .overrideProvider(OUTBOX_PORT)
    .useValue({ agregar })
    .overrideProvider(PACIENTES_PORT)
    .useValue({ obtenerFicha: async () => FICHA_PACIENTE })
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
  agregar.mockClear();
  jaulas.limpiar();
  ahora = AHORA_ALTA;
  const g03 = await jaulas.crear(CLINICA_A, SEDE_1, { ...CAMPOS_JAULA, codigo: 'G-03' });
  origen = g03.datos.jaulaId;
  memoria.sembrar(TRAMO_ALTA.tramoId, abrirTramo(ESTANCIA_ID, g03, INGRESO_ALTA));
  memoria.estancia.ingresoEn = INGRESO_ALTA;
  const uci = await jaulas.crear(CLINICA_A, SEDE_1, {
    ...CAMPOS_JAULA,
    codigo: 'UCI-01',
    area: 'UCI',
    tarifaNoche: '150000.00',
    categoriaImpuesto: 'EXENTO',
  });
  destino = uci.datos.jaulaId;
});

function alta(
  datos: Record<string, unknown> = {},
  {
    sede = SEDE_1,
    auth = token(),
    ruta = RUTA,
  }: { sede?: string | null; auth?: string | null; ruta?: string } = {},
) {
  const req = api.post(ruta + '/alta').set('X-Correlacion-Id', CORRELACION_ALTA);
  if (sede) req.set('X-Sede-Id', sede);
  if (auth) req.set('Authorization', auth);
  return req.send({ motivoAlta: 'MEJORIA', version: 1, ...datos });
}

function previa(auth: string | null = token(), ruta = RUTA) {
  const req = api.get(ruta + '/liquidacion-previa');
  return auth ? req.set('Authorization', auth) : req;
}

function trasladar() {
  return api
    .post(RUTA + '/traslados')
    .set('Authorization', token())
    .set('X-Sede-Id', SEDE_1)
    .send({ jaulaId: destino, version: 1, motivo: 'Cuidados intensivos' });
}

const nocheG03 = (fecha: string) => ({
  fecha,
  jaulaCodigo: 'G-03',
  area: 'GENERAL',
  tarifaNoche: '80000.00',
});

it('Alta: cobra las noches del 2 y 3, libera la jaula y añade ALTA_REGISTRADA al outbox', async () => {
  const { body } = await alta({ indicaciones: '  Control.  ' }).expect(200);
  expect(body).toEqual({
    altaEn: '2026-12-04T11:00:00-05:00',
    noches: [nocheG03('2026-12-02'), nocheG03('2026-12-03')],
  });
  expect(await memoria.listarOcupadas(CLINICA_A, SEDE_1, [origen])).toEqual(new Set());
  expect(memoria.tramos.get(TRAMO_ALTA.tramoId)?.hasta).toEqual(AHORA_ALTA);
  expect(memoria.estancia).toMatchObject({
    estado: 'CERRADA',
    altaEn: AHORA_ALTA,
    version: 2,
    indicacionesAlta: 'Control.',
  });
  expect(agregar).toHaveBeenCalledTimes(1);
  expect(agregar.mock.calls[0][0]).toMatchObject({
    tipoEvento: 'ALTA_REGISTRADA',
    correlacionId: CORRELACION_ALTA,
    ocurridoEn: body.altaEn,
    datos: { ingresoEn: '2026-12-02T00:20:00-05:00', altaEn: body.altaEn, noches: body.noches },
  });
});

it('Con traslado: cobra 80.000 por G-03 el 2 y 150.000 por UCI-01 el 3', async () => {
  ahora = new Date('2026-12-03T10:00:00-05:00');
  await trasladar().expect(201);
  ahora = AHORA_ALTA;
  const { body } = await alta({ version: 2 }).expect(200);
  expect(body.noches).toEqual([
    nocheG03('2026-12-02'),
    { fecha: '2026-12-03', jaulaCodigo: 'UCI-01', area: 'UCI', tarifaNoche: '150000.00' },
  ]);
});

it('Mismo día: cobra una noche y guarda indicaciones vacías como nulas', async () => {
  ahora = new Date('2026-12-02T11:00:00-05:00');
  const { body } = await alta({ indicaciones: '   ' }).expect(200);
  expect(body.noches).toEqual([nocheG03('2026-12-02')]);
  expect(memoria.estancia.indicacionesAlta).toBeNull();
});

it('Cerrada: rechaza una segunda alta, la previa y un traslado con el mismo aviso', async () => {
  await alta().expect(200);
  for (const req of [alta(), previa(), trasladar()]) {
    const { body } = await req.expect(409);
    expect(body).toMatchObject({
      codigoError: 'HOSPITALIZACION_CERRADA',
      mensaje: 'La hospitalización ya tiene alta.',
    });
  }
  expect(agregar).toHaveBeenCalledTimes(1);
});

it('Vista previa: tres noches sin impuestos y las mismas noches al confirmar con reloj fijo', async () => {
  ahora = new Date('2026-12-05T11:00:00-05:00');
  const { body } = await previa().expect(200);
  expect(body).toEqual({
    noches: ['2026-12-02', '2026-12-03', '2026-12-04'].map(nocheG03),
    totalBase: '240000.00',
  });
  expect(memoria.estancia).toMatchObject({ estado: 'ACTIVA', version: 1 });
  expect(memoria.tramos.get(TRAMO_ALTA.tramoId)?.hasta).toBeNull();
  expect(agregar).not.toHaveBeenCalled();
  expect((await alta().expect(200)).body.noches).toEqual(body.noches);
});

it.each(['ADMIN_CLINICA', 'RECEPCIONISTA', 'CAJERO', 'AUX_FARMACIA', 'SUPERADMIN'])(
  'El rol %s recibe 403 para el alta y solo ADMIN_CLINICA puede consultar la previa',
  async (rol) => {
    const auth = token({ roles: [rol] });
    expect((await alta({}, { auth }).expect(403)).body.codigoError).toBe('PROHIBIDO');
    const respuesta = await previa(auth).expect(rol === 'ADMIN_CLINICA' ? 200 : 403);
    if (rol !== 'ADMIN_CLINICA') expect(respuesta.body.codigoError).toBe('PROHIBIDO');
  },
);

it('Ambos endpoints requieren token', async () => {
  for (const req of [alta({}, { auth: null }), previa(null)]) {
    expect((await req.expect(401)).body.codigoError).toBe('NO_AUTENTICADO');
  }
});

it.each([null, randomUUID()])('El alta requiere una sede activa del token (%s)', async (sede) => {
  const { body } = await alta({}, { sede }).expect(403);
  expect(body.codigoError).toBe('SEDE_NO_PERMITIDA');
});

it('La sede activa ajena da 404 en el alta y la sede fuera del token da 404 en la previa', async () => {
  for (const req of [alta({}, { sede: SEDE_2 }), previa(token({ sedes: [SEDE_2] }))]) {
    const { body } = await req.expect(404);
    expect(body).toMatchObject({
      codigoError: 'HOSPITALIZACION_NO_ENCONTRADA',
      mensaje: 'La hospitalización no existe en la clínica.',
    });
  }
});

it('Un UUID inexistente o de otra clínica da 404 en ambos endpoints', async () => {
  const ruta = '/api/hospitalizaciones/' + randomUUID();
  const auth = token({ clinicaId: OTRA_CLINICA });
  for (const req of [alta({}, { ruta }), previa(token(), ruta), alta({}, { auth }), previa(auth)]) {
    expect((await req.expect(404)).body.codigoError).toBe('HOSPITALIZACION_NO_ENCONTRADA');
  }
});

it('Versión obsoleta y alta simultánea al inicio del tramo devuelven el conflicto', async () => {
  const { body } = await alta({ version: 2 }).expect(409);
  expect(body).toMatchObject({
    codigoError: 'VERSION_EN_CONFLICTO',
    mensaje: 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
  });
  ahora = INGRESO_ALTA;
  expect((await alta().expect(409)).body.codigoError).toBe('VERSION_EN_CONFLICTO');
  expect(agregar).not.toHaveBeenCalled();
});

it.each([
  ['motivoAlta', undefined],
  ['motivoAlta', 'OTRO'],
  ['motivoAlta', null],
  ['version', undefined],
  ['version', 0],
  ['version', -1],
  ['version', 1e21],
  ['version', 1.2],
  ['version', '1'],
  ['indicaciones', 20],
  ['indicaciones', null],
  ['indicaciones', 'x\u0000y'],
  ['indicaciones', '🐾'.repeat(2001)],
  ['altaEn', '2026-12-04'],
])('Valida el campo %s', async (campo, valor) => {
  const { body } = await alta({ [campo]: valor }).expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    mensaje: 'Uno o más datos no cumplen las reglas; revise los campos marcados.',
    detalles: [expect.objectContaining({ campo })],
  });
  if (valor === 'x\u0000y')
    expect(body.detalles[0].problema).toBe('No puede contener el carácter nulo.');
});

it('Acepta 2000 puntos de código tras recortar indicaciones', async () => {
  const texto = '🐾'.repeat(2000);
  await alta({ indicaciones: ' ' + texto + ' ' }).expect(200);
  expect(memoria.estancia.indicacionesAlta).toBe(texto);
});

it('Un identificador inválido devuelve DATOS_INVALIDOS en ambos endpoints', async () => {
  const ruta = '/api/hospitalizaciones/invalida';
  for (const req of [alta({}, { ruta }), previa(token(), ruta)]) {
    expect((await req.expect(400)).body.detalles).toMatchObject([{ campo: 'hospitalizacionId' }]);
  }
});

it('OpenAPI documenta roles, sede, ejemplos y errores de ambos endpoints', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  const ruta = '/api/hospitalizaciones/{hospitalizacionId}';
  const post = body.paths[ruta + '/alta'].post;
  const get = body.paths[ruta + '/liquidacion-previa'].get;
  expect(post.description).toBe('Rol VETERINARIO.');
  expect(get.description).toContain('VETERINARIO y ADMIN_CLINICA');
  expect(post.parameters).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'X-Sede-Id', required: true }),
      expect.objectContaining({ name: 'hospitalizacionId', required: true }),
    ]),
  );
  expect(get.parameters).toEqual([
    expect.objectContaining({ name: 'hospitalizacionId', required: true }),
  ]);
  expect(body.components.schemas.RegistrarAltaHospitalariaDto.required.sort()).toEqual([
    'motivoAlta',
    'version',
  ]);
  expect(post.responses['200'].content['application/json'].schema.example.altaEn).toBe(
    '2026-12-04T11:00:00-05:00',
  );
  expect(get.responses['200'].content['application/json'].schema.example.totalBase).toBe(
    '230000.00',
  );
  expect(Object.keys(post.responses).sort()).toEqual(['200', '400', '401', '403', '404', '409']);
  expect(Object.keys(get.responses).sort()).toEqual(['200', '400', '401', '403', '404', '409']);
  expect(post.responses['409'].description).toContain('VERSION_EN_CONFLICTO');
  expect(get.responses['409'].description).toBe('HOSPITALIZACION_CERRADA');
});
