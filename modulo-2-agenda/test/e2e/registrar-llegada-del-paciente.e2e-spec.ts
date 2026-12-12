// Feature M2-008
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ESTADOS_AGENDA, type EstadoAgenda } from '../../src/domain/model/citas/agenda';
import { citaProgramada, citaUrgente } from '../../src/domain/model/citas/cita';
import { CITA_CAMBIO_REPOSITORY } from '../../src/domain/ports/out/citas/cita-cambio.repository.port';
import { CITA_REPOSITORY } from '../../src/domain/ports/out/citas/cita.repository.port';
import { HORARIOS_REPOSITORY } from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import { CambiosCitaEnMemoria } from '../support/cita-cambio';
import { FECHA_CITA, fechaCita, transaccionEnMemoria } from '../support/citas';
import { CLINICA_B, FRANJA, HorariosEnMemoria, VET_M0 } from '../support/horarios';
import { FICHA_PACIENTE, SERVICIO_AGENDA, SERVICIO_ID } from '../support/pacientes';
import {
  CLINICA_A,
  SEDE_1,
  SEDE_2,
  USUARIO_1,
  claimsBase,
  firmarToken,
  generarParRsa,
} from '../support/tokens';

const par = generarParRsa();
const entorno = { ...process.env };
const horarios = new HorariosEnMemoria();
const citas = new CambiosCitaEnMemoria(horarios);
const acciones = ['llegada', 'inasistencia'] as const;
const versionActual = { version: 1 };
const token = (extra = {}) => 'Bearer ' + firmarToken(par, claimsBase(extra));
const recepcion = token();
const iso = (hora: string) => `${FECHA_CITA}T${hora}:00-05:00`;
let ahora: Date;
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
    .overrideProvider(CITA_REPOSITORY)
    .useValue(citas)
    .overrideProvider(CITA_CAMBIO_REPOSITORY)
    .useValue(citas)
    .overrideProvider(HORARIOS_REPOSITORY)
    .useValue(horarios)
    .overrideProvider(TRANSACCION_PORT)
    .useValue(transaccionEnMemoria)
    .overrideProvider(RELOJ_HORARIOS)
    .useValue(() => ahora)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  configurarAplicacion(app, []);
  configurarSwagger(app, 'Agenda', '0.1.0');
  await app.listen(0, '127.0.0.1');
  api = request(app.getHttpServer());
});

afterAll(async () => {
  await app?.close();
  process.env = entorno;
});

beforeEach(async () => {
  ahora = fechaCita('09:50');
  citas.limpiar();
  horarios.limpiar();
  await horarios.reemplazarFranjas(CLINICA_A, VET_M0, [FRANJA], 0, ahora);
});

function datos(sedeId = SEDE_1, clinicaId = CLINICA_A) {
  return {
    sedeId,
    clinicaId,
    usuarioId: USUARIO_1,
    zonaHoraria: 'America/Bogota',
    agendadaEn: fechaCita('08:00'),
    ficha: FICHA_PACIENTE,
  };
}

function reservar(inicio = fechaCita('10:00'), sedeId = SEDE_1, clinicaId = CLINICA_A) {
  return citas.insertar(
    citaProgramada(datos(sedeId, clinicaId), inicio, VET_M0, {
      ...SERVICIO_AGENDA,
      servicioId: SERVICIO_ID,
    }),
  );
}

function cambiar(
  citaId: string,
  accion: (typeof acciones)[number],
  body = {},
  sede: string | null = SEDE_1,
  auth = recepcion,
) {
  const req = api.patch(`/api/citas/${citaId}/${accion}`).set('Authorization', auth);
  if (sede) req.set('X-Sede-Id', sede);
  return req.send(body);
}

function listar() {
  return api
    .get('/api/citas')
    .set('Authorization', recepcion)
    .set('X-Sede-Id', SEDE_1)
    .query({ desde: FECHA_CITA, hasta: FECHA_CITA });
}

function historial(citaId: string) {
  return api.get(`/api/citas/${citaId}/cambios`).set('Authorization', recepcion);
}

it('Llegada: a las 09:50 cambia la cita de las 10:00 y la agenda devuelve EN_SALA con llegadaEn', async () => {
  const id = await reservar();
  const otraSede = await reservar(fechaCita('11:00'), SEDE_2);
  const manana = await reservar(fechaCita('10:00', '2026-12-22'));
  const resultado = await cambiar(id.toUpperCase(), 'llegada', versionActual).expect(200);
  expect(resultado.body).toEqual({ estado: 'EN_SALA', llegadaEn: iso('09:50'), version: 2 });
  const agenda = await listar().expect(200);
  expect(agenda.body.items).toHaveLength(1);
  expect(agenda.body.items[0]).toMatchObject({ citaId: id, ...resultado.body });
  expect(agenda.body.items.map((item: { citaId: string }) => item.citaId)).not.toContain(otraSede);
  expect(agenda.body.items.map((item: { citaId: string }) => item.citaId)).not.toContain(manana);
  expect((await historial(id).expect(200)).body.items).toEqual([]);
});

it.each([
  ['mañana', '2026-12-22'],
  ['ayer', '2026-12-20'],
])('Otro día: llega para una cita de %s', async (_dia, fecha) => {
  const id = await reservar(fechaCita('10:00', fecha));
  const { body } = await cambiar(id, 'llegada', versionActual).expect(409);
  expect(body).toMatchObject({
    codigoError: 'CITA_NO_ES_DE_HOY',
    mensaje: 'Solo se registra la llegada de citas de hoy.',
  });
});

it('Cancelada: el aviso de transición se devuelve incluso si la cita es de mañana', async () => {
  const id = await reservar(fechaCita('10:00', '2026-12-22'));
  citas.estadosAgenda.set(id, 'CANCELADA');
  const { body } = await cambiar(id, 'llegada', versionActual).expect(409);
  expect(body).toMatchObject({
    codigoError: 'TRANSICION_NO_PERMITIDA',
    mensaje: 'El estado actual de la cita no permite esta acción.',
  });
});

it('Inasistencia: a las 10:20 cambia la cita de las 10:00 y aparece en el historial', async () => {
  ahora = fechaCita('10:20');
  const id = await reservar();
  expect((await cambiar(id, 'inasistencia', versionActual).expect(200)).body).toEqual({
    estado: 'NO_ASISTIO',
    version: 2,
  });
  expect((await historial(id).expect(200)).body.items).toEqual([
    expect.objectContaining({
      tipo: 'INASISTENCIA',
      inicioAnterior: iso('10:00'),
      inicioNuevo: null,
      veterinarioAnterior: { veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre },
      veterinarioNuevo: null,
      motivo: null,
      observacion: null,
      registradoPor: { usuarioId: USUARIO_1, nombre: 'Ana Pérez' },
      registradoEn: iso('10:20'),
    }),
  ]);
});

it('Demasiado pronto: rechaza a las 10:05 y admite a las 10:15 exactas', async () => {
  ahora = fechaCita('10:05');
  const id = await reservar();
  const { body } = await cambiar(id, 'inasistencia', versionActual).expect(409);
  expect(body).toMatchObject({
    codigoError: 'TRANSICION_NO_PERMITIDA',
    mensaje: 'El estado actual de la cita no permite esta acción.',
  });
  expect((await historial(id).expect(200)).body.items).toEqual([]);
  ahora = fechaCita('10:15');
  await cambiar(id, 'inasistencia', versionActual).expect(200);
});

it('Hoy local: acepta las 20:00 aunque en UTC sea mañana y rechaza las 00:30 locales de mañana', async () => {
  ahora = fechaCita('19:50');
  const hoy = await reservar(fechaCita('20:00'));
  const manana = await reservar(fechaCita('00:30', '2026-12-22'));
  await cambiar(hoy, 'llegada', versionActual).expect(200);
  expect((await cambiar(manana, 'llegada', versionActual).expect(409)).body.codigoError).toBe(
    'CITA_NO_ES_DE_HOY',
  );
});

it('Una cita de ayer puede marcarse como inasistencia', async () => {
  const id = await reservar(fechaCita('10:00', '2026-12-20'));
  await cambiar(id, 'inasistencia', versionActual).expect(200);
});

const combinaciones = acciones.flatMap((accion) =>
  ESTADOS_AGENDA.map((estado) => [accion, estado] as const),
);

it.each(combinaciones)('Transición HTTP de %s desde %s', async (accion, estado: EstadoAgenda) => {
  ahora = fechaCita('10:20');
  const id = await reservar();
  citas.estadosAgenda.set(id, estado);
  if (estado === 'PROGRAMADA') {
    await cambiar(id, accion, versionActual).expect(200);
  } else {
    expect((await cambiar(id, accion, versionActual).expect(409)).body.codigoError).toBe(
      'TRANSICION_NO_PERMITIDA',
    );
  }
});

it.each(acciones)('%s: una urgencia que ya está EN_SALA se rechaza', async (accion) => {
  const id = await citas.insertar(citaUrgente({ ...datos(), motivo: 'Urgencia' }, null));
  expect((await cambiar(id, accion, versionActual).expect(409)).body.codigoError).toBe(
    'TRANSICION_NO_PERMITIDA',
  );
});

it.each(acciones)('%s: otra sede de la clínica y otra clínica responden 404', async (accion) => {
  const otra = await reservar(fechaCita('10:00'), SEDE_2);
  const ajena = await reservar(fechaCita('10:00'), SEDE_1, CLINICA_B);
  const ambasSedes = token({ sedes: [SEDE_1, SEDE_2] });
  for (const id of [otra, ajena]) {
    expect(
      (await cambiar(id, accion, versionActual, SEDE_1, ambasSedes).expect(404)).body.codigoError,
    ).toBe('CITA_NO_ENCONTRADA');
  }
});

it('BR-001: NO_ASISTIO no vuelve a EN_SALA ni a PROGRAMADA y tampoco se cancela', async () => {
  ahora = fechaCita('10:20');
  const id = await reservar();
  await cambiar(id, 'inasistencia', versionActual).expect(200);
  const { body } = await cambiar(id, 'llegada', { version: 2 }).expect(409);
  expect(body.codigoError).toBe('TRANSICION_NO_PERMITIDA');
  for (const [accion, solicitud] of [
    ['reprogramar', { inicio: iso('11:00') }],
    ['cancelar', { motivo: 'SOLICITUD_TUTOR' }],
  ] as const) {
    const respuesta = await api
      .patch(`/api/citas/${id}/${accion}`)
      .set('Authorization', recepcion)
      .send({ ...solicitud, version: 2 })
      .expect(409);
    expect(respuesta.body.codigoError).toBe('TRANSICION_NO_PERMITIDA');
  }
  expect((await listar().expect(200)).body.items[0]).toMatchObject({
    estado: 'NO_ASISTIO',
    version: 2,
  });
  expect((await historial(id).expect(200)).body.items).toHaveLength(1);
});

it.each(acciones)('%s: versión obsoleta se comprueba antes de la transición', async (accion) => {
  const id = await reservar();
  citas.estadosAgenda.set(id, 'CANCELADA');
  expect((await cambiar(id, accion, { version: 0 }).expect(409)).body.codigoError).toBe(
    'VERSION_EN_CONFLICTO',
  );
});

it.each(acciones)('%s: valida UUID, cuerpo y parámetros adicionales', async (accion) => {
  const id = await reservar();
  expect((await cambiar('no-es-uuid', accion, versionActual).expect(404)).body.codigoError).toBe(
    'CITA_NO_ENCONTRADA',
  );
  for (const invalida of [
    {},
    { version: 1.5 },
    { version: '1' },
    { version: 1, motivo: 'extra' },
  ]) {
    expect((await cambiar(id, accion, invalida).expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
  }
  expect(
    (await cambiar(id, accion, versionActual).query({ extra: 'dato' }).expect(400)).body
      .codigoError,
  ).toBe('DATOS_INVALIDOS');
});

it.each(acciones)('%s: exige sede válida y rol de recepción o administración', async (accion) => {
  ahora = fechaCita('10:20');
  const id = await reservar();
  for (const sede of [null, SEDE_2]) {
    expect((await cambiar(id, accion, versionActual, sede).expect(403)).body.codigoError).toBe(
      'SEDE_NO_PERMITIDA',
    );
  }
  for (const rol of ['VETERINARIO', 'CAJERO']) {
    expect(
      (await cambiar(id, accion, versionActual, SEDE_1, token({ roles: [rol] })).expect(403)).body
        .codigoError,
    ).toBe('PROHIBIDO');
  }
  await cambiar(id, accion, versionActual, SEDE_1, token({ roles: ['ADMIN_CLINICA'] })).expect(200);
});

it('OpenAPI declara roles, cabecera obligatoria, ejemplos y errores de las dos acciones', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  for (const accion of acciones) {
    const op = body.paths[`/api/citas/{citaId}/${accion}`].patch;
    expect(op.description).toContain('RECEPCIONISTA, ADMIN_CLINICA');
    expect(op.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'X-Sede-Id', in: 'header', required: true }),
        expect.objectContaining({ name: 'citaId', in: 'path' }),
      ]),
    );
    expect(body.components.schemas.LlegadaDto.properties.version).toMatchObject({
      type: 'integer',
      example: 1,
    });
    expect(op.responses[200].content['application/json'].schema.example).toMatchObject({
      version: 2,
    });
    expect(op.responses[400].description).toContain('DATOS_INVALIDOS');
    expect(op.responses[401].description).toContain('NO_AUTENTICADO');
    expect(op.responses[403].description).toContain('SEDE_NO_PERMITIDA');
    expect(op.responses[404].description).toContain('CITA_NO_ENCONTRADA');
    expect(op.responses[409].description).toContain(
      'VERSION_EN_CONFLICTO, TRANSICION_NO_PERMITIDA',
    );
    if (accion === 'llegada') expect(op.responses[409].description).toContain('CITA_NO_ES_DE_HOY');
  }
});
