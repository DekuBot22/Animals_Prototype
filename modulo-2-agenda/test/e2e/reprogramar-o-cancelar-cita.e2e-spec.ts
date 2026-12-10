// Feature M2-007
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ESTADOS_AGENDA } from '../../src/domain/model/citas/agenda';
import { citaProgramada } from '../../src/domain/model/citas/cita';
import { CITA_CAMBIO_REPOSITORY } from '../../src/domain/ports/out/citas/cita-cambio.repository.port';
import { CITA_REPOSITORY } from '../../src/domain/ports/out/citas/cita.repository.port';
import { HORARIOS_REPOSITORY } from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { PACIENTES_PORT } from '../../src/domain/ports/out/pacientes.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import { CambiosCitaEnMemoria } from '../support/cita-cambio';
import { FECHA_CITA, OTRO_VETERINARIO, fechaCita, transaccionEnMemoria } from '../support/citas';
import { CLINICA_B, FRANJA, HorariosEnMemoria, VET_M0 } from '../support/horarios';
import {
  FICHA_PACIENTE,
  MASCOTA_ID,
  OTRA_MASCOTA_ID,
  SERVICIO_AGENDA,
  SERVICIO_ID,
} from '../support/pacientes';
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
const pacientes = { obtenerFicha: jest.fn(), obtenerServicio: jest.fn() };
const servicio = { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID, agendable: true };
const agendaCompleta = [FRANJA, { ...FRANJA, horaInicio: '13:00', horaFin: '17:00' }];
const token = (claims = {}) => 'Bearer ' + firmarToken(par, claimsBase(claims));
const recepcion = token();
const iso = (hora: string) => FECHA_CITA + 'T' + hora + ':00-05:00';
const mover = { inicio: iso('15:00'), version: 1 };
const cancelar = { motivo: 'SOLICITUD_TUTOR', version: 1 };
let ahora = fechaCita('09:00');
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
    .overrideProvider(PACIENTES_PORT)
    .useValue(pacientes)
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
  ahora = fechaCita('09:00');
  citas.limpiar();
  horarios.limpiar();
  pacientes.obtenerServicio.mockReset().mockResolvedValue(servicio);
  pacientes.obtenerFicha.mockReset().mockImplementation(async (mascotaId: string) => ({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, mascotaId },
  }));
  for (const veterinario of [VET_M0, OTRO_VETERINARIO]) {
    await horarios.reemplazarFranjas(CLINICA_A, veterinario, agendaCompleta, 0, ahora);
  }
});

function reservar(
  hora = '10:00',
  mascotaId = MASCOTA_ID,
  veterinario = VET_M0,
  clinicaId = CLINICA_A,
  sedeId = SEDE_1,
) {
  return citas.insertar(
    citaProgramada(
      {
        clinicaId,
        sedeId,
        usuarioId: USUARIO_1,
        zonaHoraria: 'America/Bogota',
        agendadaEn: fechaCita('08:00'),
        ficha: { ...FICHA_PACIENTE, mascota: { ...FICHA_PACIENTE.mascota, mascotaId } },
      },
      fechaCita(hora),
      veterinario,
      servicio,
    ),
  );
}

function patch(
  citaId: string,
  accion: 'reprogramar' | 'cancelar',
  body: object,
  autorizacion = recepcion,
) {
  return api
    .patch('/api/citas/' + citaId + '/' + accion)
    .set('Authorization', autorizacion)
    .send(body);
}

function historial(citaId: string, autorizacion = recepcion) {
  return api.get('/api/citas/' + citaId + '/cambios').set('Authorization', autorizacion);
}

function disponibilidad(citaId?: string, servicioId = SERVICIO_ID) {
  return api
    .get('/api/disponibilidad')
    .set('Authorization', recepcion)
    .set('X-Sede-Id', SEDE_1)
    .query({
      fecha: FECHA_CITA,
      servicioId,
      veterinarioId: VET_M0.veterinarioId,
      ...(citaId ? { citaId } : {}),
    });
}

it('Reprogramar conserva la duración y el historial guarda la hora anterior', async () => {
  const id = await reservar();
  const { body } = await patch(id.toUpperCase(), 'reprogramar', mover).expect(200);
  const detalle = await api
    .get('/api/citas/' + id)
    .set('Authorization', recepcion)
    .expect(200);
  expect(body).toEqual(detalle.body);
  expect(body).toMatchObject({ inicio: iso('15:00'), fin: iso('15:30'), version: 2 });
  const cambios = await historial(id).expect(200);
  expect(cambios.body.items).toEqual([
    expect.objectContaining({
      tipo: 'REPROGRAMACION',
      inicioAnterior: iso('10:00'),
      inicioNuevo: iso('15:00'),
    }),
  ]);
  expect(citas.citas.get(id)).toMatchObject({ agendadaEn: ahora, zonaHoraria: 'America/Bogota' });
  expect(pacientes.obtenerServicio).not.toHaveBeenCalled();
  expect(pacientes.obtenerFicha).not.toHaveBeenCalled();
});

it('Espacio ocupado por otra mascota rechaza la reprogramación', async () => {
  const id = await reservar();
  await reservar('15:00', OTRA_MASCOTA_ID);
  const { body } = await patch(id, 'reprogramar', mover).expect(409);
  expect(body).toMatchObject({
    codigoError: 'HORARIO_OCUPADO',
    mensaje: 'El veterinario ya tiene una cita que se cruza con ese espacio.',
  });
  await historial(id).expect(200, { items: [] });
});

it('Historial de reprogramación y cancelación muestra quién, cuándo, hora anterior y motivo', async () => {
  const id = await reservar();
  await patch(id, 'reprogramar', { ...mover, observacion: ' Cambio solicitado ' }).expect(200);
  const segundoAutor = '9858f0e2-57a2-4659-9ff3-725a3ce73467';
  ahora = fechaCita('09:15');
  await patch(
    id,
    'cancelar',
    { ...cancelar, version: 2 },
    token({ roles: ['ADMIN_CLINICA'], sub: segundoAutor, nombre: 'Luis Cruz' }),
  ).expect(200);
  const { body } = await historial(id).expect(200);
  expect(body.items).toEqual([
    expect.objectContaining({
      tipo: 'REPROGRAMACION',
      inicioAnterior: iso('10:00'),
      inicioNuevo: iso('15:00'),
      veterinarioAnterior: { veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre },
      veterinarioNuevo: { veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre },
      observacion: 'Cambio solicitado',
      motivo: null,
      registradoPor: { usuarioId: USUARIO_1, nombre: 'Ana Pérez' },
      registradoEn: iso('09:00'),
    }),
    expect.objectContaining({
      tipo: 'CANCELACION',
      motivo: 'SOLICITUD_TUTOR',
      registradoPor: { usuarioId: segundoAutor, nombre: 'Luis Cruz' },
      registradoEn: iso('09:15'),
    }),
  ]);
});

it('Cancelar libera el espacio, lo excluye de las activas y permite agendar otra cita', async () => {
  const id = await reservar();
  const espacio = expect.objectContaining({ inicio: iso('10:00') });
  expect((await disponibilidad().expect(200)).body.espacios).not.toContainEqual(espacio);
  expect((await patch(id, 'cancelar', cancelar).expect(200)).body).toMatchObject({
    estado: 'CANCELADA',
    version: 2,
  });
  expect((await disponibilidad().expect(200)).body.espacios).toContainEqual(espacio);
  expect(
    await citas.listarProgramadas(CLINICA_A, [VET_M0.veterinarioId], {
      inicio: fechaCita('10:00'),
      fin: fechaCita('10:30'),
    }),
  ).toEqual([]);
  await api
    .post('/api/citas')
    .set('Authorization', recepcion)
    .set('X-Sede-Id', SEDE_1)
    .send({
      mascotaId: OTRA_MASCOTA_ID,
      servicioId: SERVICIO_ID,
      veterinarioId: VET_M0.veterinarioId,
      inicio: iso('10:00'),
    })
    .expect(201);
});

it.each(ESTADOS_AGENDA)('Reprogramar desde %s (Ya en sala se rechaza)', async (estado) => {
  const id = await reservar();
  citas.estadosAgenda.set(id, estado);
  const permitida = estado === 'PROGRAMADA';
  const { body } = await patch(id, 'reprogramar', mover).expect(permitida ? 200 : 409);
  if (!permitida)
    expect(body).toMatchObject({
      codigoError: 'TRANSICION_NO_PERMITIDA',
      mensaje: 'El estado actual de la cita no permite esta acción.',
    });
});

it.each(ESTADOS_AGENDA)('Cancelar desde %s (Atendida se rechaza)', async (estado) => {
  const id = await reservar();
  citas.estadosAgenda.set(id, estado);
  const permitida = estado === 'PROGRAMADA' || estado === 'EN_SALA';
  const { body } = await patch(id, 'cancelar', cancelar).expect(permitida ? 200 : 409);
  if (!permitida)
    expect(body).toMatchObject({
      codigoError: 'TRANSICION_NO_PERMITIDA',
      mensaje: 'El estado actual de la cita no permite esta acción.',
    });
});

it('Una urgencia no se reprograma y se cancela incluso después de su llegada', async () => {
  const {
    body: { citaId },
  } = await api
    .post('/api/citas/urgencias')
    .set('Authorization', recepcion)
    .set('X-Sede-Id', SEDE_1)
    .send({ mascotaId: MASCOTA_ID, motivo: 'Urgencia' })
    .expect(201);
  ahora = fechaCita('15:00');
  await patch(citaId, 'reprogramar', mover).expect(409);
  await patch(citaId, 'cancelar', cancelar).expect(200);
});

it('Permite reasignar a un veterinario activo en la sede aunque el anterior esté inactivo', async () => {
  const id = await reservar();
  await horarios.sincronizarVeterinarios(CLINICA_A, [OTRO_VETERINARIO], ahora);
  const veterinarioId = OTRO_VETERINARIO.veterinarioId;
  const { body } = await patch(id, 'reprogramar', { ...mover, inicio: iso('10:00'), veterinarioId })
    .set('X-Sede-Id', SEDE_2)
    .expect(200);
  expect(body).toMatchObject({
    inicio: iso('10:00'),
    veterinario: { veterinarioId, activo: true },
  });
});

it.each(['inactivo', 'otra sede'])('Veterinario %s no se puede elegir', async (caso) => {
  const id = await reservar();
  if (caso === 'inactivo') {
    await horarios.sincronizarVeterinarios(CLINICA_A, [VET_M0], ahora);
  } else {
    await horarios.reemplazarFranjas(
      CLINICA_A,
      OTRO_VETERINARIO,
      [{ ...FRANJA, sedeId: SEDE_2 }],
      1,
      ahora,
    );
  }
  const { body } = await patch(id, 'reprogramar', {
    ...mover,
    veterinarioId: OTRO_VETERINARIO.veterinarioId,
  }).expect(404);
  expect(body.codigoError).toBe('VETERINARIO_NO_ENCONTRADO');
});

it.each(['fuera de franja', 'en un bloqueo'])('Reprogramar %s se rechaza', async (caso) => {
  const id = await reservar();
  if (caso === 'en un bloqueo') {
    await horarios.agregarBloqueo(CLINICA_A, USUARIO_1, {
      veterinarioId: VET_M0.veterinarioId,
      inicio: fechaCita('15:00'),
      fin: fechaCita('16:00'),
      motivo: 'PERMISO',
    });
  }
  const { body } = await patch(id, 'reprogramar', {
    ...mover,
    inicio: iso(caso === 'en un bloqueo' ? '15:00' : '12:00'),
  }).expect(409);
  expect(body.codigoError).toBe('FUERA_DE_HORARIO');
});

it('Reprogramar en el pasado se rechaza y cancelar una cita pasada se permite', async () => {
  const id = await reservar();
  ahora = fechaCita('16:00');
  expect((await patch(id, 'reprogramar', mover).expect(400)).body.codigoError).toBe(
    'CITA_EN_EL_PASADO',
  );
  await patch(id, 'cancelar', cancelar).expect(200);
});

it('Mascota con otra cita en ese espacio se rechaza incluso con otro veterinario', async () => {
  const id = await reservar();
  await reservar('15:00', MASCOTA_ID, OTRO_VETERINARIO);
  expect((await patch(id, 'reprogramar', mover).expect(409)).body.codigoError).toBe(
    'MASCOTA_CON_CITA_EN_ESE_HORARIO',
  );
});

it('Mover dentro de su propio espacio funciona y repetir el mismo inicio sin reasignar se rechaza', async () => {
  const id = await reservar();
  await patch(id, 'reprogramar', { ...mover, inicio: iso('10:15') }).expect(200);
  const { body } = await patch(id, 'reprogramar', { inicio: iso('10:15'), version: 2 }).expect(400);
  expect(body.detalles).toEqual([expect.objectContaining({ campo: 'inicio' })]);
});

it('La disponibilidad para mover muestra el espacio propio parcial y usa la duración guardada', async () => {
  const id = await reservar();
  await reservar('10:45', OTRA_MASCOTA_ID);
  const espacio = expect.objectContaining({ inicio: iso('10:15') });
  expect((await disponibilidad().expect(200)).body.espacios).not.toContainEqual(espacio);
  pacientes.obtenerServicio.mockClear();
  const { body } = await disponibilidad(id).expect(200);
  expect(body.duracionMin).toBe(30);
  expect(body.espacios).toContainEqual(espacio);
  expect(body.espacios).not.toContainEqual(expect.objectContaining({ inicio: iso('10:30') }));
  expect(pacientes.obtenerServicio).not.toHaveBeenCalled();
  const otra = await reservar('09:15', MASCOTA_ID, VET_M0, CLINICA_B);
  await disponibilidad(otra).expect(404);
});

it('La disponibilidad para mover rechaza una cita de otra sede de la misma clínica', async () => {
  const id = await reservar('10:00', MASCOTA_ID, VET_M0, CLINICA_A, SEDE_2);
  const { body } = await disponibilidad(id)
    .set('Authorization', token({ sedes: [SEDE_1, SEDE_2] }))
    .expect(404);
  expect(body.codigoError).toBe('CITA_NO_ENCONTRADA');
});

it.each(['CANCELADA', 'EN_SALA'] as const)(
  'La disponibilidad para mover rechaza una cita %s',
  async (estado) => {
    const id = await reservar();
    citas.estadosAgenda.set(id, estado);
    const { body } = await disponibilidad(id).expect(404);
    expect(body.codigoError).toBe('CITA_NO_ENCONTRADA');
  },
);

it('La disponibilidad para mover rechaza un servicio distinto al de la cita', async () => {
  const id = await reservar();
  const otroServicioId = '887db5dc-fe88-4ee4-9b41-c9a89a782f18';
  const { body } = await disponibilidad(id, otroServicioId).expect(404);
  expect(body.codigoError).toBe('CITA_NO_ENCONTRADA');
});

it('La disponibilidad para mover rechaza un citaId que no es UUID', async () => {
  const { body } = await disponibilidad('no-es-uuid').expect(400);
  expect(body.codigoError).toBe('DATOS_INVALIDOS');
  expect(body.detalles).toEqual([expect.objectContaining({ campo: 'citaId' })]);
});

it('La disponibilidad para mover aplica el horario guardado y presenta la fecha del token', async () => {
  const id = await reservar();
  const { body } = await api
    .get('/api/disponibilidad')
    .set('Authorization', token({ zonaHoraria: 'Asia/Tokyo' }))
    .set('X-Sede-Id', SEDE_1)
    .query({
      fecha: '2026-12-22',
      servicioId: SERVICIO_ID,
      veterinarioId: VET_M0.veterinarioId,
      citaId: id,
    })
    .expect(200);
  expect(body.espacios).toContainEqual(
    expect.objectContaining({ inicio: '2026-12-22T05:00:00+09:00' }),
  );
});

it('La cita y versión se comprueban antes que la transición y el motivo', async () => {
  const id = await reservar();
  await patch(id, 'cancelar', cancelar).expect(200);
  const { body } = await patch(id, 'cancelar', {
    ...cancelar,
    motivo: 'MASCOTA_INACTIVADA',
  }).expect(409);
  expect(body.codigoError).toBe('VERSION_EN_CONFLICTO');
  const actual = await patch(id, 'cancelar', {
    ...cancelar,
    version: 2,
    motivo: 'INEXISTENTE',
  }).expect(409);
  expect(actual.body.codigoError).toBe('TRANSICION_NO_PERMITIDA');
  await patch('9858f0e2-57a2-4659-9ff3-725a3ce73467', 'cancelar', cancelar).expect(404);
});

it.each([
  ['inicio', { inicio: FECHA_CITA + 'T15:00:00', version: 1 }],
  ['inicio', { ...mover, inicio: iso('15:01') }],
  ['veterinarioId', { ...mover, veterinarioId: 'x' }],
  ['version', { inicio: mover.inicio }],
  ['version', { ...mover, version: 1.5 }],
  ['version', { ...mover, version: '1' }],
  ['extra', { ...mover, extra: 1 }],
  ['observacion', { ...mover, observacion: 'a'.repeat(501) }],
])('Reprogramar valida %s', async (campo, entrada) => {
  const id = await reservar();
  const { body } = await patch(id, 'reprogramar', entrada).expect(400);
  expect(body.codigoError).toBe('DATOS_INVALIDOS');
  expect(body.detalles).toEqual(expect.arrayContaining([expect.objectContaining({ campo })]));
});

it.each([
  ['motivo', { ...cancelar, motivo: 'MASCOTA_INACTIVADA' }],
  ['motivo', { ...cancelar, motivo: 'INEXISTENTE' }],
  ['observacion', { ...cancelar, motivo: 'OTRO' }],
  ['observacion', { ...cancelar, motivo: 'OTRO', observacion: '   ' }],
  ['observacion', { ...cancelar, observacion: 'a'.repeat(501) }],
  ['extra', { ...cancelar, extra: 1 }],
  ['version', { motivo: 'OTRO' }],
  ['version', { ...cancelar, version: 1.5 }],
])('Cancelar valida %s', async (campo, entrada) => {
  const id = await reservar();
  const { body } = await patch(id, 'cancelar', entrada).expect(400);
  expect(body.codigoError).toBe('DATOS_INVALIDOS');
  expect(body.detalles).toEqual(expect.arrayContaining([expect.objectContaining({ campo })]));
});

it.each(['DECISION_CLINICA', 'OTRO'])(
  'Acepta el motivo manual %s con observación',
  async (motivo) => {
    const id = await reservar();
    await patch(id, 'cancelar', { ...cancelar, motivo, observacion: ' Nota ' }).expect(200);
    expect((await historial(id).expect(200)).body.items).toEqual([
      expect.objectContaining({ motivo, observacion: 'Nota' }),
    ]);
  },
);

it('Rechaza parámetros extra en la URL de las tres operaciones', async () => {
  const id = await reservar();
  await patch(id, 'reprogramar', mover).query({ extra: 1 }).expect(400);
  await patch(id, 'cancelar', cancelar).query({ extra: 1 }).expect(400);
  await historial(id).query({ extra: 1 }).expect(400);
});

it('Aplica roles, clínica, sedes del token y UUID en las tres operaciones', async () => {
  const id = await reservar();
  for (const rol of ['VETERINARIO', 'CAJERO']) {
    const autorizacion = token({ roles: [rol] });
    await patch(id, 'reprogramar', mover, autorizacion).expect(403);
    await patch(id, 'cancelar', cancelar, autorizacion).expect(403);
    await historial(id, autorizacion).expect(rol === 'VETERINARIO' ? 200 : 403);
  }
  for (const [citaId, autorizacion] of [
    ['no-uuid', recepcion],
    [id, token({ sedes: [SEDE_2] })],
    [id, token({ clinicaId: CLINICA_B })],
  ]) {
    for (const respuesta of [
      await patch(citaId, 'reprogramar', mover, autorizacion).expect(404),
      await patch(citaId, 'cancelar', cancelar, autorizacion).expect(404),
      await historial(citaId, autorizacion).expect(404),
    ]) {
      expect(respuesta.body.codigoError).toBe('CITA_NO_ENCONTRADA');
    }
  }
});

it('OpenAPI documenta roles, ejemplos y errores sin exigir sede activa', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  const base = '/api/citas/{citaId}/';
  const reprogramar = body.paths[base + 'reprogramar'].patch;
  const cancelarCita = body.paths[base + 'cancelar'].patch;
  const cambios = body.paths[base + 'cambios'].get;
  for (const operacion of [reprogramar, cancelarCita, cambios]) {
    expect(operacion.description).toMatch(/RECEPCIONISTA.*ADMIN_CLINICA/);
    expect(operacion.responses['404'].description).toContain('CITA_NO_ENCONTRADA');
    expect(operacion.responses['200'].content['application/json'].schema.example).toBeDefined();
    expect(operacion.parameters).not.toContainEqual(expect.objectContaining({ name: 'X-Sede-Id' }));
  }
  expect(reprogramar.responses['409'].description).toContain('HORARIO_OCUPADO');
  expect(reprogramar.responses['400'].description).toContain('CITA_EN_EL_PASADO');
  expect(cancelarCita.responses['409'].description).toContain('VERSION_EN_CONFLICTO');
  expect(cambios.description).toContain('VETERINARIO');
});
