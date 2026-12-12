// Feature M2-009
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ESTADOS_AGENDA } from '../../src/domain/model/citas/agenda';
import { citaProgramada, citaUrgente } from '../../src/domain/model/citas/cita';
import { CITA_CAMBIO_REPOSITORY } from '../../src/domain/ports/out/citas/cita-cambio.repository.port';
import { CITA_REPOSITORY } from '../../src/domain/ports/out/citas/cita.repository.port';
import { SALA_ESPERA_REPOSITORY } from '../../src/domain/ports/out/citas/sala-espera.repository.port';
import { HORARIOS_REPOSITORY } from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import { CambiosCitaEnMemoria } from '../support/cita-cambio';
import { fechaCita, OTRO_VETERINARIO, transaccionEnMemoria } from '../support/citas';
import { CLINICA_B, HorariosEnMemoria, VET_M0 } from '../support/horarios';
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
const acciones = ['atender', 'devolver-a-sala'] as const;
const token = (extra: Record<string, unknown> = {}) =>
  'Bearer ' + firmarToken(par, claimsBase(extra));
const veterinario = token({ roles: ['VETERINARIO'], sedes: [SEDE_1, SEDE_2] });
const otro = token({
  roles: ['VETERINARIO'],
  sub: OTRO_VETERINARIO.veterinarioId,
  nombre: 'Dr. Ruiz',
});
const recepcion = token();
const llegada = '2026-12-21T09:50:00-05:00';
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
    PACIENTES_FRONT_URL: 'https://pacientes.test/',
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
    .overrideProvider(SALA_ESPERA_REPOSITORY)
    .useValue(citas.sala)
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

beforeEach(() => {
  ahora = fechaCita('10:06');
  citas.limpiar();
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

function programar(inicio = fechaCita('10:00'), sedeId = SEDE_1, clinicaId = CLINICA_A) {
  return citas.insertar(
    citaProgramada(datos(sedeId, clinicaId), inicio, VET_M0, {
      ...SERVICIO_AGENDA,
      servicioId: SERVICIO_ID,
    }),
  );
}

function urgencia(inicio = fechaCita('10:05'), sedeId = SEDE_1, clinicaId = CLINICA_A) {
  return citas.insertar(
    citaUrgente({ ...datos(sedeId, clinicaId), agendadaEn: inicio, motivo: 'Urgencia' }, null),
  );
}

function cambiar(
  citaId: string,
  accion: (typeof acciones)[number],
  body: object | string = { version: 2 },
  auth = veterinario,
  sede: string | null = SEDE_1,
) {
  const req = api.patch(`/api/citas/${citaId}/${accion}`).set('Authorization', auth).type('json');
  return (sede ? req.set('X-Sede-Id', sede) : req).send(body);
}

function sala(auth = veterinario, sede: string | null = SEDE_1) {
  const req = api.get('/api/sala-espera').set('Authorization', auth);
  return sede ? req.set('X-Sede-Id', sede) : req;
}

async function registrarLlegada(id: string) {
  const hora = ahora;
  ahora = fechaCita('09:50');
  try {
    await api
      .patch(`/api/citas/${id}/llegada`)
      .set('Authorization', recepcion)
      .set('X-Sede-Id', SEDE_1)
      .send({ version: 1 })
      .expect(200);
  } finally {
    ahora = hora;
  }
}

it('Orden: urgencia de las 10:05 antes que la programada a las 10:00 con llegada a las 09:50', async () => {
  const programada = await programar();
  await registrarLlegada(programada);
  const urgente = await urgencia();
  const respuesta = await sala().expect(200);
  expect(respuesta.body.items.map(({ citaId }: { citaId: string }) => citaId)).toEqual([
    urgente,
    programada,
  ]);
  expect(respuesta.body.items[1]).toMatchObject({ llegadaEn: llegada, minutosEspera: 16 });
});

it('Atender: abre la URL de la mascota y cita y registra a quien la tomó, aunque esté asignada a otro', async () => {
  const id = await programar();
  await registrarLlegada(id);
  const { body } = await cambiar(id, 'atender').expect(200);
  expect(body).toEqual({ estado: 'EN_ATENCION', version: 3, urlAtencion: expect.any(String) });
  const url = new URL(body.urlAtencion);
  expect(url.origin + url.pathname).toBe('https://pacientes.test/atenciones');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    mascotaId: FICHA_PACIENTE.mascota.mascotaId,
    citaId: id,
  });
  ahora = fechaCita('11:00');
  expect((await sala().expect(200)).body.items).toEqual([
    expect.objectContaining({
      citaId: id,
      estado: 'EN_ATENCION',
      version: 3,
      atiende: { veterinarioId: USUARIO_1, nombre: 'Ana Pérez' },
      veterinarioAsignado: { veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre },
      minutosEspera: 16,
    }),
  ]);
  expect(citas.historial).toEqual([]);
});

it('Ya tomada: rechaza al segundo veterinario con el mensaje de transición y versión anterior', async () => {
  const id = await urgencia();
  await cambiar(id, 'atender', { version: 1 }, otro).expect(200);
  ahora = new Date(ahora.getTime() + 1_000);
  const { body } = await cambiar(id, 'atender', { version: 1 }).expect(409);
  expect(body).toMatchObject({
    codigoError: 'TRANSICION_NO_PERMITIDA',
    mensaje: 'El estado actual de la cita no permite esta acción.',
  });
});

it.each(['PROGRAMADA', 'URGENCIA'] as const)(
  'Devolver: conserva la llegada de una cita %s y limpia la atención',
  async (tipo) => {
    const id = tipo === 'URGENCIA' ? await urgencia() : await programar();
    if (tipo === 'PROGRAMADA') await registrarLlegada(id);
    const version = tipo === 'URGENCIA' ? 1 : 2;
    await cambiar(id, 'atender', { version }).expect(200);
    ahora = fechaCita('10:20');
    await cambiar(id, 'devolver-a-sala', { version: version + 1 }).expect(200, {
      estado: 'EN_SALA',
      version: version + 2,
    });
    expect((await sala().expect(200)).body.items).toEqual([
      expect.objectContaining({
        citaId: id,
        estado: 'EN_SALA',
        atiende: null,
        llegadaEn: tipo === 'URGENCIA' ? '2026-12-21T10:05:00-05:00' : llegada,
        minutosEspera: tipo === 'URGENCIA' ? 15 : 30,
      }),
    ]);
    expect(citas.atenciones.has(id)).toBe(false);
    expect(citas.historial).toEqual([]);
  },
);

it('De otro: rechaza el intento de devolver con el mensaje de autor y conserva la cita', async () => {
  const id = await urgencia();
  await cambiar(id, 'atender', { version: 1 }, otro).expect(200);
  const { body } = await cambiar(id, 'devolver-a-sala', { version: 1 }).expect(403);
  expect(body).toMatchObject({
    codigoError: 'NO_ES_QUIEN_ATIENDE',
    mensaje: 'Solo el veterinario que tomó la cita puede devolverla a la sala.',
  });
  expect((await sala().expect(200)).body.items[0]).toMatchObject({
    estado: 'EN_ATENCION',
    version: 2,
    atiende: { veterinarioId: OTRO_VETERINARIO.veterinarioId },
  });
});

it('La lista filtra hoy local, sede, clínica y estado con medianoches semiabiertas', async () => {
  ahora = new Date('2026-12-22T02:00:00Z');
  await urgencia(fechaCita('23:59', '2026-12-20'));
  await urgencia(fechaCita('00:00', '2026-12-22'));
  await urgencia(fechaCita('01:00'), SEDE_2);
  await urgencia(fechaCita('01:00'), SEDE_1, CLINICA_B);
  await programar();
  const id = await urgencia(fechaCita('00:00'));
  const { body } = await sala().expect(200);
  expect(body.items).toEqual([
    expect.objectContaining({ citaId: id, llegadaEn: '2026-12-21T00:00:00-05:00' }),
  ]);
});

it('Alertas copiadas: se muestran las de la cita aunque cambie la ficha', async () => {
  const ficha = structuredClone(FICHA_PACIENTE);
  const id = await citas.insertar(
    citaUrgente({ ...datos(), ficha, agendadaEn: ahora, motivo: 'Urgencia' }, null),
  );
  ficha.mascota.alertas.length = 0;
  expect((await sala().expect(200)).body.items[0]).toMatchObject({
    citaId: id,
    alertas: FICHA_PACIENTE.mascota.alertas,
  });
});

it('En atención permanece visible y rechaza llegada, inasistencia, reprogramación, cancelación y otra toma', async () => {
  const id = await programar();
  await registrarLlegada(id);
  await cambiar(id, 'atender').expect(200);
  const solicitudes = {
    llegada: { version: 3 },
    inasistencia: { version: 3 },
    reprogramar: { version: 3, inicio: '2026-12-21T15:00:00-05:00' },
    cancelar: { version: 3, motivo: 'SOLICITUD_TUTOR' },
  };
  for (const [accion, body] of Object.entries(solicitudes)) {
    const respuesta = await api
      .patch(`/api/citas/${id}/${accion}`)
      .set('Authorization', recepcion)
      .set('X-Sede-Id', SEDE_1)
      .send(body)
      .expect(409);
    expect(respuesta.body.codigoError).toBe('TRANSICION_NO_PERMITIDA');
  }
  expect((await cambiar(id, 'atender', { version: 3 }).expect(409)).body.codigoError).toBe(
    'TRANSICION_NO_PERMITIDA',
  );
  expect((await sala().expect(200)).body.items[0]).toMatchObject({
    citaId: id,
    estado: 'EN_ATENCION',
    version: 3,
  });
});

it.each(ESTADOS_AGENDA)('Atender y devolver desde %s', async (estado) => {
  const id = await urgencia();
  if (estado === 'EN_ATENCION') await cambiar(id, 'atender', { version: 1 }).expect(200);
  else citas.fijarEstado(id, estado, fechaCita('10:05'));
  const version = estado === 'EN_ATENCION' ? 2 : 1;
  if (estado === 'EN_ATENCION') {
    expect(
      (await cambiar(id, 'devolver-a-sala', { version: 1 }).expect(409)).body.codigoError,
    ).toBe('VERSION_EN_CONFLICTO');
    await cambiar(id, 'devolver-a-sala', { version }).expect(200);
    return;
  }
  expect((await cambiar(id, 'devolver-a-sala', { version }).expect(409)).body.codigoError).toBe(
    'TRANSICION_NO_PERMITIDA',
  );
  if (estado === 'EN_SALA') {
    expect((await cambiar(id, 'atender', { version: 0 }).expect(409)).body.codigoError).toBe(
      'VERSION_EN_CONFLICTO',
    );
    await cambiar(id, 'atender', { version }).expect(200);
  } else {
    expect((await cambiar(id, 'atender', { version }).expect(409)).body.codigoError).toBe(
      'TRANSICION_NO_PERMITIDA',
    );
  }
});

it.each(acciones)('%s valida UUID, versión entera, extras y sede', async (accion) => {
  const id = await urgencia();
  expect((await cambiar('inv%C3%A1lido', accion).expect(404)).body.codigoError).toBe(
    'CITA_NO_ENCONTRADA',
  );
  const ajena = await urgencia(ahora, SEDE_2);
  expect((await cambiar(ajena, accion).expect(404)).body.codigoError).toBe('CITA_NO_ENCONTRADA');
  const otraClinica = await urgencia(ahora, SEDE_1, CLINICA_B);
  expect((await cambiar(otraClinica, accion).expect(404)).body.codigoError).toBe(
    'CITA_NO_ENCONTRADA',
  );
  for (const body of [{}, { version: '1' }, { version: 1.5 }, { version: 1, extra: true }]) {
    expect((await cambiar(id, accion, body).expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
  }
  expect((await cambiar(id, accion).query({ extra: '1' }).expect(400)).body.codigoError).toBe(
    'DATOS_INVALIDOS',
  );
  for (const sede of [null, SEDE_2]) {
    expect(
      (await cambiar(id, accion, { version: 1 }, otro, sede).expect(403)).body.codigoError,
    ).toBe('SEDE_NO_PERMITIDA');
  }
});

describe.each(acciones)('%s', (accion) => {
  it.each(['1e20', '9007199254740993'])(
    'Rechaza la versión enorme %s sin cambiar la cita',
    async (version) => {
      const id = await urgencia();
      const devolver = accion === 'devolver-a-sala';
      if (devolver) await cambiar(id, 'atender', { version: 1 }).expect(200);

      const { body } = await cambiar(id, accion, `{"version":${version}}`).expect(409);

      expect(body.codigoError).toBe('VERSION_EN_CONFLICTO');
      expect((await sala().expect(200)).body.items[0]).toMatchObject({
        citaId: id,
        estado: devolver ? 'EN_ATENCION' : 'EN_SALA',
        version: devolver ? 2 : 1,
      });
    },
  );
});

it.each(['RECEPCIONISTA', 'ADMIN_CLINICA', 'CAJERO'])(
  '%s no puede atender ni devolver',
  async (rol) => {
    const id = await urgencia();
    const auth = token({ roles: [rol] });
    for (const accion of acciones) {
      expect((await cambiar(id, accion, { version: 1 }, auth).expect(403)).body.codigoError).toBe(
        'PROHIBIDO',
      );
    }
    await sala(auth).expect(rol === 'CAJERO' ? 403 : 200);
  },
);

it('La lista requiere sede habilitada y rechaza parámetros extra', async () => {
  for (const sede of [null, SEDE_2]) {
    expect((await sala(otro, sede).expect(403)).body.codigoError).toBe('SEDE_NO_PERMITIDA');
  }
  expect((await sala().query({ extra: true }).expect(400)).body.codigoError).toBe(
    'DATOS_INVALIDOS',
  );
});

it('OpenAPI declara los tres endpoints con roles, cabecera, ejemplos y errores', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  const lista = body.paths['/api/sala-espera'].get;
  expect(lista.description).toContain('VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA');
  expect(lista.responses[200].content['application/json'].schema.example.items).toHaveLength(1);

  const operaciones = acciones.map((accion) => body.paths[`/api/citas/{citaId}/${accion}`].patch);
  for (const operacion of operaciones) {
    expect(operacion.description).toContain('VETERINARIO');
    expect(operacion.parameters).toContainEqual(
      expect.objectContaining({ name: 'citaId', in: 'path' }),
    );
    expect(operacion.responses[200].content['application/json'].schema.example).toHaveProperty(
      'version',
    );
    expect(operacion.responses[404].description).toContain('CITA_NO_ENCONTRADA');
    expect(operacion.responses[409].description).toContain(
      'TRANSICION_NO_PERMITIDA, VERSION_EN_CONFLICTO',
    );
  }
  for (const operacion of [lista, ...operaciones]) {
    expect(operacion.parameters).toContainEqual(
      expect.objectContaining({ name: 'X-Sede-Id', in: 'header', required: true }),
    );
    expect(operacion.responses[400].description).toContain('DATOS_INVALIDOS');
    expect(operacion.responses[401].description).toContain('NO_AUTENTICADO');
    expect(operacion.responses[403].description).toContain('SEDE_NO_PERMITIDA');
  }
  expect(operaciones[1].responses[403].description).toContain('NO_ES_QUIEN_ATIENDE');
  expect(body.components.schemas.VersionSalaEsperaDto.properties.version).toMatchObject({
    type: 'integer',
    example: 2,
  });
});
