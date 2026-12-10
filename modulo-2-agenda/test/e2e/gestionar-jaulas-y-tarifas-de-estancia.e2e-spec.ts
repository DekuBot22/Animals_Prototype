// Feature M2-002
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JAULA_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/jaula.repository.port';
import { JAULA_TARIFA_HISTORIAL_REPOSITORY } from '../../src/domain/ports/out/hospitalizacion/jaula-tarifa-historial.repository.port';
import { OCUPACION_JAULAS_PORT } from '../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { CAMPOS_JAULA, JaulasEnMemoria, OTRA_CLINICA, SEDE_INACTIVA } from '../support/jaulas';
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
const autorizacion = (roles: string[], clinicaId = CLINICA_A) =>
  `Bearer ${firmarToken(par, claimsBase({ roles, clinicaId, sedes: [SEDE_1] }))}`;
const admin = autorizacion(['ADMIN_CLINICA']);
const adminB = autorizacion(['ADMIN_CLINICA'], OTRA_CLINICA);
const veterinario = autorizacion(['VETERINARIO']);
const recepcionista = autorizacion(['RECEPCIONISTA']);
const memoria = new JaulasEnMemoria();
const listarOcupadas = jest.fn();
let app: NestExpressApplication;
let api: ReturnType<typeof request>;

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
    .useValue(memoria)
    .overrideProvider(JAULA_TARIFA_HISTORIAL_REPOSITORY)
    .useValue(memoria)
    .overrideProvider(TRANSACCION_PORT)
    .useValue(memoria)
    .overrideProvider(OCUPACION_JAULAS_PORT)
    .useValue({ listarOcupadas })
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
  memoria.limpiar();
  listarOcupadas.mockReset().mockResolvedValue(new Set());
});

function alta(datos: Record<string, unknown> = {}, token = admin) {
  return api
    .post('/admin/jaulas')
    .set('Authorization', token)
    .send({ ...CAMPOS_JAULA, sedeId: SEDE_1, ...datos });
}

async function crear(): Promise<string> {
  const { body } = await alta().expect(201);
  return body.jaulaId as string;
}

function editar(id: string, datos: Record<string, unknown> = {}, token = admin) {
  return api
    .put(`/admin/jaulas/${id}`)
    .set('Authorization', token)
    .send({ ...CAMPOS_JAULA, version: 1, ...datos });
}

function estado(id: string, estado: string, version = 1, token = admin) {
  return api
    .patch(`/admin/jaulas/${id}/estado`)
    .set('Authorization', token)
    .send({ estado, version });
}

function listado(token = admin, consulta: object = {}) {
  return api
    .get('/admin/jaulas')
    .set('Authorization', token)
    .query({ sedeId: SEDE_1, ...consulta });
}

function operativas(consulta: object = {}, token = veterinario, sede = SEDE_1) {
  return api.get('/api/jaulas').set('Authorization', token).set('X-Sede-Id', sede).query(consulta);
}

function historial(id: string, token = admin) {
  return api.get(`/admin/jaulas/${id}/historial-tarifas`).set('Authorization', token);
}

it('Crear jaula: queda activa y disponible para ingresos', async () => {
  const id = await crear();
  await historial(id).expect(200, { items: [] });
  await operativas({ soloDisponibles: true, area: 'GENERAL' }).expect(200, {
    items: [{ ...CAMPOS_JAULA, jaulaId: id, estado: 'ACTIVA', ocupada: false }],
  });
  expect((await listado().expect(200)).body.items[0]).toMatchObject({ jaulaId: id, version: 1 });
  await operativas({ area: 'UCI' }).expect(200, { items: [] });
});

it('Sede inactiva: rechaza crear una jaula aunque la sede pertenezca a la clínica', async () => {
  const respuesta = await alta({ sedeId: SEDE_INACTIVA }).expect(404);
  expect(respuesta.body).toMatchObject({
    codigoError: 'SEDE_NO_ENCONTRADA',
    mensaje: 'La sede no existe en la clínica o está inactiva.',
  });
});

it('Código repetido: misma sede rechaza, otra sede permite y archivar libera el código', async () => {
  const id = await crear();
  expect((await alta().expect(409)).body).toMatchObject({
    codigoError: 'JAULA_DUPLICADA',
    mensaje: 'Ya existe una jaula con ese código en la sede.',
  });
  await alta({ sedeId: SEDE_2 }).expect(201);
  const segunda = await alta({ codigo: 'G-02' }).expect(201);
  const duplicadoAlEditar = await editar(segunda.body.jaulaId).expect(409);
  expect(duplicadoAlEditar.body.codigoError).toBe('JAULA_DUPLICADA');
  await estado(id, 'ARCHIVADA').expect(200);
  const nueva = await alta().expect(201);
  expect(nueva.body.jaulaId).not.toBe(id);
});

it('Cambio de tarifa: conserva la auditoría y la consulta de ingreso devuelve la tarifa nueva', async () => {
  const id = await crear();
  listarOcupadas.mockResolvedValue(new Set([id]));
  await editar(id, { tarifaNoche: '90000' }).expect(200, { version: 2 });
  const respuesta = await historial(id).expect(200);
  expect(respuesta.body.items).toEqual([
    {
      historialId: expect.any(String),
      tarifaAnterior: '80000.00',
      tarifaNueva: '90000.00',
      categoriaAnterior: 'GENERAL',
      categoriaNueva: 'GENERAL',
      cambiadoPor: USUARIO_1,
      cambiadoEn: '2026-12-08T21:30:00-05:00',
    },
  ]);
  expect((await operativas().expect(200)).body.items[0]).toMatchObject({
    tarifaNoche: '90000.00',
    ocupada: true,
  });
  expect((await listado().expect(200)).body.items[0].ocupada).toBe(true);
  await operativas({ soloDisponibles: true }).expect(200, { items: [] });
  listarOcupadas.mockResolvedValue(new Set());
  expect((await operativas({ soloDisponibles: true }).expect(200)).body.items).toMatchObject([
    { jaulaId: id, tarifaNoche: '90000.00' },
  ]);
});

it('Orden del historial: muestra primero el cambio de tarifa más reciente', async () => {
  const id = await crear();
  await editar(id, { tarifaNoche: '90000' }).expect(200, { version: 2 });
  memoria.instanteHistorial = new Date('2026-12-09T03:30:00Z');
  await editar(id, { version: 2, tarifaNoche: '95000' }).expect(200, { version: 3 });

  const respuesta = await historial(id).expect(200);
  expect(respuesta.body.items).toMatchObject([
    { tarifaNueva: '95000.00', cambiadoEn: '2026-12-08T22:30:00-05:00' },
    { tarifaNueva: '90000.00', cambiadoEn: '2026-12-08T21:30:00-05:00' },
  ]);
});

it('Cambio de categoría: se registra con la misma tarifa, editar solo el código no agrega historial', async () => {
  const id = await crear();
  await editar(id, { categoriaImpuesto: 'EXENTO' }).expect(200, { version: 2 });
  await editar(id, { version: 2, codigo: 'G-03', categoriaImpuesto: 'EXENTO' }).expect(200);
  const respuesta = await historial(id).expect(200);
  expect(respuesta.body.items).toMatchObject([
    {
      tarifaAnterior: '80000.00',
      tarifaNueva: '80000.00',
      categoriaAnterior: 'GENERAL',
      categoriaNueva: 'EXENTO',
    },
  ]);
});

it('Ocupada: impide poner fuera de servicio o archivar', async () => {
  const id = await crear();
  listarOcupadas.mockResolvedValue(new Set([id]));
  for (const destino of ['FUERA_DE_SERVICIO', 'ARCHIVADA']) {
    const respuesta = await estado(id, destino).expect(409);
    expect(respuesta.body).toMatchObject({
      codigoError: 'JAULA_OCUPADA',
      mensaje: 'La jaula tiene un paciente.',
    });
  }
});

it('Área y tamaño de una jaula ocupada: los protege y permite cambiar código, tarifa y categoría', async () => {
  const id = await crear();
  listarOcupadas.mockResolvedValue(new Set([id]));
  for (const datos of [{ area: 'UCI' }, { tamanoMaximo: 'GIGANTE' }]) {
    const respuesta = await editar(id, datos).expect(409);
    expect(respuesta.body.codigoError).toBe('JAULA_OCUPADA');
  }
  await editar(id, { codigo: 'G-02', tarifaNoche: '1.25', categoriaImpuesto: 'EXENTO' }).expect(
    200,
  );
  expect((await listado().expect(200)).body.items[0]).toMatchObject({
    codigo: 'G-02',
    tarifaNoche: '1.25',
    categoriaImpuesto: 'EXENTO',
  });
});

it('Fuera de servicio: deja de ofrecerse para ingresos o traslados', async () => {
  const id = await crear();
  await estado(id, 'FUERA_DE_SERVICIO').expect(200, { version: 2 });
  await operativas({ soloDisponibles: true }).expect(200, { items: [] });
  expect((await operativas().expect(200)).body.items[0].estado).toBe('FUERA_DE_SERVICIO');
});

it('Reactivar: vuelve a ofrecerse para ingresos y traslados', async () => {
  const id = await crear();
  await estado(id, 'FUERA_DE_SERVICIO').expect(200);
  await estado(id, 'ACTIVA', 2).expect(200, { version: 3 });
  expect((await operativas({ soloDisponibles: true }).expect(200)).body.items).toMatchObject([
    { jaulaId: id, estado: 'ACTIVA' },
  ]);
});

it('Repetir el estado vigente conserva la versión y una versión desactualizada se rechaza', async () => {
  const id = await crear();
  await estado(id, 'ACTIVA').expect(200, { version: 1 });
  await estado(id, 'FUERA_DE_SERVICIO').expect(200, { version: 2 });
  await estado(id, 'FUERA_DE_SERVICIO', 2).expect(200, { version: 2 });
  expect((await estado(id, 'ACTIVA', 1).expect(409)).body.codigoError).toBe('VERSION_EN_CONFLICTO');
});

it('Archivada: rechaza editar y cambiar de estado, y permite consultar el historial conservado', async () => {
  const id = await crear();
  await editar(id, { tarifaNoche: '90000' }).expect(200);
  const historialVigente = (await historial(id).expect(200)).body;
  expect(historialVigente.items).toMatchObject([{ tarifaNueva: '90000.00' }]);
  await estado(id, 'FUERA_DE_SERVICIO', 2).expect(200);
  await estado(id, 'ARCHIVADA', 3).expect(200);
  const intentos = await Promise.all([
    estado(id, 'ACTIVA', 4),
    estado(id, 'FUERA_DE_SERVICIO', 4),
    editar(id, { version: 4 }),
  ]);
  expect(intentos.map(({ status }) => status)).toEqual([404, 404, 404]);
  for (const intento of intentos) {
    expect(intento.body).toMatchObject({
      codigoError: 'JAULA_NO_ENCONTRADA',
      mensaje: 'La jaula no existe en la sede o está archivada.',
    });
  }
  await listado().expect(200, { items: [] });
  await operativas().expect(200, { items: [] });
  expect((await listado(admin, { incluirArchivadas: true }).expect(200)).body.items).toMatchObject([
    { jaulaId: id, estado: 'ARCHIVADA' },
  ]);
  await historial(id).expect(200, historialVigente);
  expect((await historial(SEDE_INACTIVA).expect(404)).body.codigoError).toBe('JAULA_NO_ENCONTRADA');
});

it('Aislamiento: otra clínica no ve ni cambia jaulas ni historial', async () => {
  const id = await crear();
  await editar(id, { tarifaNoche: '90000' }).expect(200);
  await listado(adminB).expect(200, { items: [] });
  await operativas({}, adminB).expect(200, { items: [] });
  const intentos = await Promise.all([
    editar(id, { version: 2 }, adminB),
    estado(id, 'ARCHIVADA', 2, adminB),
    historial(id, adminB),
  ]);
  expect(intentos.map(({ status }) => status)).toEqual([404, 404, 404]);
  await alta({}, adminB).expect(201);
  expect((await listado().expect(200)).body.items).toMatchObject([{ jaulaId: id, version: 2 }]);
  expect((await historial(id).expect(200)).body.items).toMatchObject([{ tarifaNueva: '90000.00' }]);
});

it('Tarifas inválidas: rechaza negativos, exceso de decimales, números, ausencia y texto no numérico', async () => {
  const id = await crear();
  for (const tarifaNoche of ['-0.01', '1.001', 'abc', 12, undefined, '10000000000.00']) {
    const respuestas = await Promise.all([
      alta({ codigo: 'G-02', tarifaNoche }).expect(400),
      editar(id, { tarifaNoche }).expect(400),
    ]);
    for (const respuesta of respuestas) {
      expect(respuesta.body).toMatchObject({
        codigoError: 'TARIFA_INVALIDA',
        mensaje: 'La tarifa debe ser un decimal >= 0 con máximo 2 decimales.',
      });
    }
  }
});

it('Tarifa cero: se admite y sale en JSON como texto decimal exacto', async () => {
  await alta({ tarifaNoche: '0' }).expect(201);
  const resultado = await operativas().expect(200);
  expect(resultado.body.items[0].tarifaNoche).toBe('0.00');
});

it('Dos PUT con la misma versión: uno guarda y el otro responde VERSION_EN_CONFLICTO', async () => {
  const id = await crear();
  const resultados = await Promise.all([
    editar(id, { tarifaNoche: '90000' }),
    editar(id, { tarifaNoche: '95000' }),
  ]);
  expect(resultados.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(resultados.find(({ status }) => status === 409)?.body).toMatchObject({
    codigoError: 'VERSION_EN_CONFLICTO',
    mensaje: 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
  });
  expect((await historial(id).expect(200)).body.items).toHaveLength(1);
});

it('Valida sede, formato y filtros, y respeta los roles y la sede activa', async () => {
  expect((await alta({ sedeId: USUARIO_1 }).expect(404)).body.codigoError).toBe(
    'SEDE_NO_ENCONTRADA',
  );
  expect((await alta({ codigo: 'g-01' }).expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
  await alta({}, veterinario).expect(403);
  await listado(veterinario).expect(403);
  await operativas({}, recepcionista).expect(403);
  await operativas({}, veterinario, SEDE_2).expect(403);
  await api.get('/api/jaulas').set('Authorization', veterinario).expect(403);
  await operativas({ soloDisponibles: 'tal vez' }).expect(400);
  await alta({ sedeId: SEDE_2 }).expect(201);
  await operativas().expect(200, { items: [] });
});

it('OpenAPI documenta los seis endpoints, los roles, los ejemplos y la cabecera de sede', async () => {
  const respuesta = await api.get('/docs-json').expect(200);
  const rutas = respuesta.body.paths;
  expect(rutas['/admin/jaulas'].get.description).toContain('ADMIN_CLINICA');
  expect(rutas['/admin/jaulas'].post.responses['409'].description).toContain('JAULA_DUPLICADA');
  expect(rutas['/admin/jaulas/{jaulaId}'].put.responses['409'].description).toContain(
    'VERSION_EN_CONFLICTO',
  );
  expect(rutas['/admin/jaulas/{jaulaId}/estado'].patch.responses['409'].description).toContain(
    'JAULA_OCUPADA',
  );
  expect(
    rutas['/admin/jaulas/{jaulaId}/historial-tarifas'].get.responses['200'].content[
      'application/json'
    ].example,
  ).toBeDefined();
  expect(rutas['/api/jaulas'].get.description).toContain('VETERINARIO');
  expect(rutas['/api/jaulas'].get.parameters).toContainEqual(
    expect.objectContaining({ name: 'X-Sede-Id', in: 'header', required: true }),
  );
});
