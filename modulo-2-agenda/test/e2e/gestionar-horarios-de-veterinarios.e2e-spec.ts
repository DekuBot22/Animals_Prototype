// Feature M2-001
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { horarioSinBloqueos } from '../../src/domain/model/horarios/agenda-veterinario';
import { CITAS_EN_RANGO_PORT } from '../../src/domain/ports/out/horarios/citas-en-rango.port';
import { HORARIOS_REPOSITORY } from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { PLATAFORMA_PORT } from '../../src/domain/ports/out/plataforma.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import {
  cita,
  CLINICA_B,
  DATOS_M0,
  FRANJA,
  HorariosEnMemoria,
  INSTANTE,
  VETERINARIO,
  VET_M0,
} from '../support/horarios';
import {
  claimsBase,
  CLINICA_A,
  firmarToken,
  generarParRsa,
  SEDE_1,
  SEDE_2,
} from '../support/tokens';

const par = generarParRsa();
const administrador = `Bearer ${firmarToken(par, claimsBase({ roles: ['ADMIN_CLINICA'] }))}`;
const administradorB = `Bearer ${firmarToken(par, claimsBase({ clinicaId: CLINICA_B, roles: ['ADMIN_CLINICA'] }))}`;
const recepcionista = `Bearer ${firmarToken(par, claimsBase({ sedes: [SEDE_1, SEDE_2] }))}`;
const entorno = { ...process.env };

const memoria = new HorariosEnMemoria();
const plataforma = { veterinariosActivos: jest.fn(), sedes: jest.fn(), clinica: jest.fn() };
const citas = { listar: jest.fn() };
const bloqueado = {
  veterinarioId: VETERINARIO,
  inicio: '2026-12-20T00:00:00-05:00',
  fin: '2026-12-27T00:00:00-05:00',
  motivo: 'VACACIONES',
};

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
    .overrideProvider(HORARIOS_REPOSITORY)
    .useValue(memoria)
    .overrideProvider(PLATAFORMA_PORT)
    .useValue(plataforma)
    .overrideProvider(CITAS_EN_RANGO_PORT)
    .useValue(citas)
    .overrideProvider(RELOJ_HORARIOS)
    .useValue(() => INSTANTE)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  configurarAplicacion(app, []);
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
  jest.resetAllMocks();
  plataforma.veterinariosActivos.mockResolvedValue([VET_M0]);
  plataforma.sedes.mockResolvedValue(DATOS_M0.sedes);
  plataforma.clinica.mockResolvedValue(DATOS_M0.clinica);
  citas.listar.mockResolvedValue([]);
});

function guardar(franjas = [FRANJA], version?: number, token = administrador) {
  return api
    .put(`/admin/veterinarios/${VETERINARIO}/franjas`)
    .set('Authorization', token)
    .send({ franjas, version });
}

function altaBloqueo(token = administrador) {
  return api.post('/admin/bloqueos').set('Authorization', token).send(bloqueado);
}

async function espacioOfrecido(espacio = cita()) {
  const agenda = await memoria.obtenerAgenda(CLINICA_A, VETERINARIO);
  if (!agenda) throw new Error('Falta la agenda para probar el espacio.');
  const respuesta = await api
    .get('/admin/bloqueos')
    .set('Authorization', administrador)
    .query({
      veterinarioId: VETERINARIO,
      desde: espacio.inicio.toISOString(),
      hasta: espacio.fin.toISOString(),
    })
    .expect(200);
  const bloqueos = respuesta.body.items as { inicio: string; fin: string }[];
  return horarioSinBloqueos(
    agenda,
    espacio.sedeId,
    espacio,
    'America/Bogota',
    bloqueos.map((b) => ({
      inicio: new Date(b.inicio),
      fin: new Date(b.fin),
    })),
  );
}

it('Franjas por sede', async () => {
  const franjas = Array.from({ length: 5 }, (_, i) => [
    { ...FRANJA, diaSemana: i + 1 },
    { sedeId: SEDE_2, diaSemana: i + 1, horaInicio: '14:00', horaFin: '18:00' },
  ]).flat();
  await guardar(franjas).expect(200, { version: 1, citasFueraDeHorario: [] });
  const horarios = await api
    .get('/admin/veterinarios')
    .set('Authorization', administrador)
    .expect(200);
  expect(horarios.body.items[0].franjas).toEqual(franjas);
  plataforma.veterinariosActivos.mockClear();
  for (const sede of [SEDE_1, SEDE_2]) {
    await api
      .get('/api/veterinarios')
      .set('Authorization', recepcionista)
      .set('X-Sede-Id', sede)
      .expect(200, { items: [{ veterinarioId: VETERINARIO, nombre: VET_M0.nombre }] });
  }
  expect(plataforma.veterinariosActivos).not.toHaveBeenCalled();
  const tarde = cita({
    sedeId: SEDE_2,
    inicio: new Date('2026-12-21T15:00:00-05:00'),
    fin: new Date('2026-12-21T15:30:00-05:00'),
  });
  expect(await espacioOfrecido()).toBe(true);
  expect(await espacioOfrecido(tarde)).toBe(true);
  expect(await espacioOfrecido({ ...tarde, sedeId: SEDE_1 })).toBe(false);
});

it('Franja superpuesta entre sedes', async () => {
  await guardar().expect(200);
  const respuesta = await guardar(
    [FRANJA, { ...FRANJA, sedeId: SEDE_2, horaInicio: '11:00', horaFin: '13:00' }],
    1,
  ).expect(409);
  expect(respuesta.body).toMatchObject({
    codigoError: 'FRANJA_SUPERPUESTA',
    mensaje: 'El veterinario ya tiene una franja que se cruza con esa (en esta u otra sede).',
  });
  expect(await memoria.obtenerAgenda(CLINICA_A, VETERINARIO)).toMatchObject({
    version: 1,
    franjas: [FRANJA],
  });
});

it('Veterinario retirado queda visible como inactivo y permite quitar sus franjas', async () => {
  await guardar().expect(200);
  const programada = Object.freeze(cita());
  citas.listar.mockResolvedValue([programada]);
  plataforma.veterinariosActivos.mockResolvedValue([]);
  const respuesta = await api
    .get('/admin/veterinarios')
    .set('Authorization', administrador)
    .expect(200);
  expect(respuesta.body.items).toEqual([
    expect.objectContaining({ veterinarioId: VETERINARIO, activoEnM0: false, franjas: [FRANJA] }),
  ]);
  await api
    .get('/api/veterinarios')
    .set('Authorization', recepcionista)
    .set('X-Sede-Id', SEDE_1)
    .expect(200, { items: [] });
  expect(citas.listar).toHaveBeenCalledTimes(1);
  await guardar([], 1).expect(200, {
    version: 2,
    citasFueraDeHorario: [
      {
        citaId: programada.citaId,
        inicio: '2026-12-21T09:00:00-05:00',
        mascotaNombre: programada.mascotaNombre,
      },
    ],
  });
  await api
    .get('/admin/veterinarios')
    .set('Authorization', administrador)
    .expect(200)
    .expect(({ body }) => expect(body.items).toEqual([]));
});

it('Quitar las franjas del veterinario retirado conserva la copia inactiva', async () => {
  await guardar().expect(200);
  plataforma.veterinariosActivos.mockResolvedValue([]);
  await api.get('/admin/veterinarios').set('Authorization', administrador).expect(200);
  const anterior = await memoria.obtenerAgenda(CLINICA_A, VETERINARIO);
  expect(anterior).toMatchObject({ activoEnM0: false, version: 1, franjas: [FRANJA] });
  await guardar([], 1).expect(200, { version: 2, citasFueraDeHorario: [] });
  expect(await memoria.obtenerAgenda(CLINICA_A, VETERINARIO)).toEqual({
    ...anterior,
    activoEnM0: false,
    version: 2,
    franjas: [],
  });
});

it('GET /admin/veterinarios devuelve los nombres y estados de las sedes de M0', async () => {
  plataforma.sedes.mockResolvedValue([DATOS_M0.sedes[0], { ...DATOS_M0.sedes[1], activa: false }]);
  const { body } = await api
    .get('/admin/veterinarios')
    .set('Authorization', administrador)
    .expect(200);
  expect(body.origen).toBe('PLATAFORMA');
  expect(body.sedes).toEqual([
    { sedeId: SEDE_1, nombre: 'Centro', activa: true },
    { sedeId: SEDE_2, nombre: 'Norte', activa: false },
  ]);
});

it('GET /admin/veterinarios devuelve los nombres y estados de las sedes de la copia local', async () => {
  await guardar().expect(200);
  await api.post('/admin/plataforma/sincronizar').set('Authorization', administrador).expect(200);
  plataforma.sedes.mockRejectedValue(new DependenciaNoDisponibleError('PLATAFORMA_NO_DISPONIBLE'));
  const { body } = await api
    .get('/admin/veterinarios')
    .set('Authorization', administrador)
    .expect(200);
  expect(body.origen).toBe('COPIA_LOCAL');
  expect(body.sedes).toEqual([
    { sedeId: SEDE_1, nombre: 'Centro', activa: true },
    { sedeId: SEDE_2, nombre: 'Norte', activa: true },
  ]);
});

it('M0 no responde: muestra la copia, PUT devuelve 424 y no guarda cambios', async () => {
  await guardar().expect(200);
  const fuera = new DependenciaNoDisponibleError('PLATAFORMA_NO_DISPONIBLE');
  plataforma.veterinariosActivos.mockRejectedValue(fuera);
  plataforma.clinica.mockRejectedValue(fuera);
  const respuesta = await api
    .get('/admin/veterinarios')
    .set('Authorization', administrador)
    .expect(200);
  expect(respuesta.body).toMatchObject({
    origen: 'COPIA_LOCAL',
    sincronizadoEn: '2026-12-08T10:00:00-05:00',
    items: [expect.objectContaining({ franjas: [FRANJA], version: 1 })],
  });
  await guardar([], 1)
    .expect(424)
    .expect(({ body }) => expect(body.codigoError).toBe('PLATAFORMA_NO_DISPONIBLE'));
  expect(await memoria.obtenerAgenda(CLINICA_A, VETERINARIO)).toMatchObject({
    version: 1,
    franjas: [FRANJA],
  });
  await api.post('/admin/plataforma/sincronizar').set('Authorization', administrador).expect(424);
  expect(await memoria.leerClinicaSedes(CLINICA_A)).toBeNull();
  plataforma.veterinariosActivos.mockClear();
  await api
    .get('/api/veterinarios')
    .set('Authorization', recepcionista)
    .set('X-Sede-Id', SEDE_1)
    .expect(200, {
      items: [{ veterinarioId: VETERINARIO, nombre: VET_M0.nombre }],
    });
  await altaBloqueo().expect(201);
  expect(plataforma.veterinariosActivos).not.toHaveBeenCalled();
});

it('Bloqueo impide ofrecer un espacio con horario durante las vacaciones', async () => {
  await guardar().expect(200);
  expect(await espacioOfrecido()).toBe(true);
  const { body } = await altaBloqueo().expect(201);
  expect(await espacioOfrecido()).toBe(false);
  await api
    .get('/admin/bloqueos')
    .set('Authorization', administrador)
    .expect(200)
    .expect(({ body: lista }) =>
      expect(lista.items).toMatchObject([
        {
          bloqueoId: body.bloqueoId,
          inicio: bloqueado.inicio,
          fin: bloqueado.fin,
          creadoEn: '2026-12-08T10:00:00-05:00',
        },
      ]),
    );
});

it.each(['inexistente', 'inactivo', 'sin franjas'])(
  'POST /admin/bloqueos rechaza un veterinario %s',
  async (estado) => {
    if (estado === 'inactivo') {
      await guardar().expect(200);
      await memoria.sincronizarVeterinarios(CLINICA_A, [], INSTANTE);
    }
    if (estado === 'sin franjas') {
      await memoria.sincronizarVeterinarios(CLINICA_A, [VET_M0], INSTANTE);
    }
    await altaBloqueo()
      .expect(404)
      .expect(({ body }) => expect(body.codigoError).toBe('VETERINARIO_NO_ENCONTRADO'));
    expect(await memoria.listarBloqueos(CLINICA_A, {})).toEqual([]);
  },
);

it.each([bloqueado.inicio, '2026-12-19T00:00:00-05:00'])(
  'GET /admin/bloqueos rechaza hasta igual o anterior a desde (%s)',
  async (hasta) => {
    await api
      .get('/admin/bloqueos')
      .set('Authorization', administrador)
      .query({ desde: bloqueado.inicio, hasta })
      .expect(400)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          codigoError: 'DATOS_INVALIDOS',
          detalles: [{ campo: 'hasta', problema: 'Debe ser posterior a desde.' }],
        }),
      );
  },
);

it('Citas en el rango: rechaza el bloqueo y devuelve las dos citas activas', async () => {
  await guardar().expect(200);
  const luna = cita();
  const milo = cita({ mascotaNombre: 'Milo' });
  citas.listar.mockResolvedValue([
    luna,
    milo,
    cita({ estado: 'CANCELADA' }),
    cita({ inicio: new Date(bloqueado.fin), fin: new Date('2026-12-28T00:00:00-05:00') }),
  ]);
  const respuesta = await altaBloqueo().expect(409);
  expect(respuesta.body).toMatchObject({
    codigoError: 'CITAS_EN_BLOQUEO',
    mensaje: 'Hay citas activas en ese rango; reprográmelas antes de bloquear.',
    citas: [luna, milo].map(({ citaId, mascotaNombre }) => ({
      citaId,
      mascotaNombre,
      inicio: '2026-12-21T09:00:00-05:00',
    })),
  });
  await api.get('/admin/bloqueos').set('Authorization', administrador).expect(200, { items: [] });
  expect(citas.listar).toHaveBeenLastCalledWith({
    clinicaId: CLINICA_A,
    veterinarioId: VETERINARIO,
    desde: new Date(bloqueado.inicio),
    hasta: new Date(bloqueado.fin),
  });
});

it('Quitar un bloqueo vuelve a ofrecer espacios de ese rango', async () => {
  await guardar().expect(200);
  const { body } = await altaBloqueo().expect(201);
  expect(await espacioOfrecido()).toBe(false);
  await api
    .delete(`/admin/bloqueos/${body.bloqueoId}`)
    .set('Authorization', administrador)
    .expect(204);
  expect(await espacioOfrecido()).toBe(true);
});

it('Sincronización actualiza el nombre que leerán los recordatorios y la copia de sedes', async () => {
  await api
    .post('/admin/plataforma/sincronizar')
    .set('Authorization', administrador)
    .expect(200, DATOS_M0);
  const clinica = { ...DATOS_M0.clinica, nombreComercial: 'Patitas Norte' };
  plataforma.clinica.mockResolvedValue(clinica);
  await api.post('/admin/plataforma/sincronizar').set('Authorization', administrador).expect(200);
  expect(await memoria.leerClinicaSedes(CLINICA_A)).toEqual({ ...DATOS_M0, clinica });
  expect(plataforma.clinica).toHaveBeenLastCalledWith(CLINICA_A);
});

it.each([{ horaInicio: '08:05' }, { horaInicio: '23:00', horaFin: '01:00' }])(
  'FRANJA_INVALIDA rechaza las horas fuera de regla %j',
  async (cambio) => {
    await guardar([{ ...FRANJA, ...cambio }])
      .expect(400)
      .expect(({ body }) => expect(body.codigoError).toBe('FRANJA_INVALIDA'));
    expect(await memoria.obtenerAgenda(CLINICA_A, VETERINARIO)).toBeNull();
  },
);

it('Reemplazar las franjas lista las citas programadas fuera de horario y no mueve citas', async () => {
  const dentro = cita();
  const fuera = cita({ sedeId: SEDE_2, mascotaNombre: 'Milo' });
  const urgencia = cita({ sedeId: SEDE_2, tipo: 'URGENCIA', estado: 'EN_SALA' });
  citas.listar.mockResolvedValue([dentro, fuera, urgencia]);
  await guardar().expect(200, {
    version: 1,
    citasFueraDeHorario: [
      { citaId: fuera.citaId, mascotaNombre: 'Milo', inicio: '2026-12-21T09:00:00-05:00' },
    ],
  });
  expect(fuera.inicio.toISOString()).toBe('2026-12-21T14:00:00.000Z');
});

it('Actualiza el nombre del veterinario con cada consulta de Plataforma', async () => {
  await guardar().expect(200);
  plataforma.veterinariosActivos.mockResolvedValue([{ ...VET_M0, nombre: 'Ana Gómez' }]);
  const { body } = await api
    .get('/admin/veterinarios')
    .set('Authorization', administrador)
    .expect(200);
  expect(body.items[0]).toMatchObject({ nombre: 'Ana Gómez', version: 1, franjas: [FRANJA] });
  expect(await memoria.obtenerAgenda(CLINICA_A, VETERINARIO)).toMatchObject({
    nombre: 'Ana Gómez',
  });
});

it('Aislamiento: otra clínica no ve ni modifica franjas, bloqueos ni copias', async () => {
  await guardar().expect(200);
  const { body } = await altaBloqueo().expect(201);
  await api.post('/admin/plataforma/sincronizar').set('Authorization', administrador).expect(200);
  plataforma.veterinariosActivos.mockRejectedValueOnce(
    new DependenciaNoDisponibleError('PLATAFORMA_NO_DISPONIBLE'),
  );
  await api
    .get('/admin/veterinarios')
    .set('Authorization', administradorB)
    .expect(200, { origen: 'COPIA_LOCAL', items: [], sincronizadoEn: null, sedes: [] });
  await api.get('/admin/bloqueos').set('Authorization', administradorB).expect(200, { items: [] });
  await api
    .delete(`/admin/bloqueos/${body.bloqueoId}`)
    .set('Authorization', administradorB)
    .expect(404);
  plataforma.veterinariosActivos.mockResolvedValueOnce([]);
  await guardar([], 1, administradorB).expect(404);
  await guardar([], 1, administradorB)
    .expect(409)
    .expect(({ body: error }) => expect(error.codigoError).toBe('VERSION_EN_CONFLICTO'));
  await guardar([{ ...FRANJA, sedeId: SEDE_2 }], 0, administradorB).expect(200);
  expect(await memoria.obtenerAgenda(CLINICA_B, VETERINARIO)).toMatchObject({
    version: 1,
    franjas: [{ ...FRANJA, sedeId: SEDE_2 }],
  });
  plataforma.clinica.mockResolvedValueOnce({ ...DATOS_M0.clinica, nombreComercial: 'Clínica B' });
  await api.post('/admin/plataforma/sincronizar').set('Authorization', administradorB).expect(200);
  expect(await memoria.leerClinicaSedes(CLINICA_A)).toEqual(DATOS_M0);
  expect(await memoria.leerClinicaSedes(CLINICA_B)).toMatchObject({
    clinica: { nombreComercial: 'Clínica B' },
  });
  expect(await memoria.obtenerAgenda(CLINICA_A, VETERINARIO)).toMatchObject({
    version: 1,
    franjas: [FRANJA],
  });
  expect(await memoria.listarBloqueos(CLINICA_A, {})).toHaveLength(1);
});

it('Dos PUT simultáneos con la misma versión dejan solo el conjunto ganador', async () => {
  await guardar().expect(200);
  const otra = { ...FRANJA, sedeId: SEDE_2 };
  const resultados = await Promise.all([guardar([FRANJA], 1), guardar([otra], 1)]);
  expect(resultados.map((r) => r.status).sort()).toEqual([200, 409]);
  const ganador = resultados[0].status === 200 ? FRANJA : otra;
  expect(await memoria.obtenerAgenda(CLINICA_A, VETERINARIO)).toMatchObject({
    version: 2,
    franjas: [ganador],
  });
});

it('Valida el rol, la sede activa, los datos de entrada y publica las rutas en OpenAPI', async () => {
  await api.get('/admin/veterinarios').expect(401);
  await api.get('/admin/veterinarios').set('Authorization', recepcionista).expect(403);
  await api.get('/api/veterinarios').set('Authorization', recepcionista).expect(403);
  const { body } = await api
    .put(`/admin/veterinarios/${VETERINARIO}/franjas`)
    .set('Authorization', administrador)
    .send({ franjas: [[]] })
    .expect(400);
  expect(body.codigoError).toBe('DATOS_INVALIDOS');
  await api
    .post('/admin/bloqueos')
    .set('Authorization', administrador)
    .send({ ...bloqueado, fin: bloqueado.inicio })
    .expect(400)
    .expect(({ body }) => expect(body.codigoError).toBe('BLOQUEO_INVALIDO'));
  const docs = await api.get('/docs-json').expect(200);
  expect(
    docs.body.paths['/admin/veterinarios/{veterinarioId}/franjas'].put.responses['409'],
  ).toBeDefined();
  expect(docs.body.paths['/api/veterinarios'].get.parameters).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: 'X-Sede-Id', required: true })]),
  );
});
