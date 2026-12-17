// Feature M2-005
// Feature M2-006
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../src/domain/errors/mascota-no-encontrada.error';
import { ServicioNoEncontradoError } from '../../src/domain/errors/servicio-no-encontrado.error';
import { CITAS_EN_RANGO_PORT } from '../../src/domain/ports/out/horarios/citas-en-rango.port';
import { CITA_REPOSITORY } from '../../src/domain/ports/out/citas/cita.repository.port';
import { HORARIOS_REPOSITORY } from '../../src/domain/ports/out/horarios/horarios.repository.port';
import { PACIENTES_PORT } from '../../src/domain/ports/out/pacientes.port';
import { PLATAFORMA_PORT } from '../../src/domain/ports/out/plataforma.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import {
  CitasEnMemoria,
  fechaCita,
  FECHA_CITA,
  OTRO_VETERINARIO,
  transaccionEnMemoria,
} from '../support/citas';
import {
  CLINICA_B,
  DATOS_M0,
  FRANJA,
  HorariosEnMemoria,
  VETERINARIO,
  VET_M0,
} from '../support/horarios';
import {
  FICHA_PACIENTE,
  MASCOTA_ID,
  OTRA_MASCOTA_ID,
  SERVICIO_AGENDA,
  SERVICIO_ID,
} from '../support/pacientes';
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
const token = (roles: string[] = ['RECEPCIONISTA'], clinicaId = CLINICA_A) =>
  `Bearer ${firmarToken(par, claimsBase({ roles, clinicaId, sedes: [SEDE_1, SEDE_2] }))}`;
const recepcion = token();
const admin = token(['ADMIN_CLINICA']);
const veterinario = token(['VETERINARIO']);
const entorno = { ...process.env };
const horarios = new HorariosEnMemoria();
const citas = new CitasEnMemoria();
const pacientes = { obtenerFicha: jest.fn(), obtenerServicio: jest.fn() };
const plataforma = { veterinariosActivos: async () => [VET_M0], sedes: async () => DATOS_M0.sedes };
let ahora: Date;
let app: NestExpressApplication;
let api: ReturnType<typeof request>;

const iso = (hora: string, fecha = FECHA_CITA) => `${fecha}T${hora}:00-05:00`;
const solicitud = {
  mascotaId: MASCOTA_ID,
  servicioId: SERVICIO_ID,
  veterinarioId: VETERINARIO,
  inicio: iso('10:00'),
};
const consulta = { fecha: FECHA_CITA, servicioId: SERVICIO_ID, veterinarioId: VETERINARIO };
const urgente = { mascotaId: MASCOTA_ID, motivo: 'Dificultad respiratoria' };

const fuera = {
  codigoError: 'FUERA_DE_HORARIO',
  mensaje: 'El espacio está fuera del horario del veterinario o dentro de un bloqueo.',
};
const fallecida = {
  codigoError: 'MASCOTA_FALLECIDA',
  mensaje: 'La mascota está registrada como fallecida.',
};
const noAgendable = {
  codigoError: 'SERVICIO_NO_AGENDABLE',
  mensaje: 'El servicio no se puede agendar.',
};
const faltaVet = {
  codigoError: 'VETERINARIO_NO_ENCONTRADO',
  mensaje: 'El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede.',
};
const caido = {
  codigoError: 'PACIENTES_NO_DISPONIBLE',
  mensaje: 'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.',
};
const invalido = {
  codigoError: 'DATOS_INVALIDOS',
  mensaje: 'Uno o más datos no cumplen las reglas; revise los campos marcados.',
};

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
    .useValue(horarios)
    .overrideProvider(CITA_REPOSITORY)
    .useValue(citas)
    .overrideProvider(CITAS_EN_RANGO_PORT)
    .useValue(citas)
    .overrideProvider(PACIENTES_PORT)
    .useValue(pacientes)
    .overrideProvider(PLATAFORMA_PORT)
    .useValue(plataforma)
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
  ahora = fechaCita('08:05');
  horarios.limpiar();
  citas.citas.clear();
  await horarios.reemplazarFranjas(CLINICA_A, VET_M0, [FRANJA], 0, ahora);
  await horarios.reemplazarFranjas(CLINICA_A, OTRO_VETERINARIO, [FRANJA], 0, ahora);
  pacientes.obtenerFicha.mockReset().mockImplementation(async (mascotaId: string) => ({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, mascotaId },
  }));
  pacientes.obtenerServicio.mockReset().mockResolvedValue({ ...SERVICIO_AGENDA, agendable: true });
});

function reservar(
  cuerpo: Record<string, unknown> = solicitud,
  autorizacion = recepcion,
  sede: string | null = SEDE_1,
) {
  const peticion = api.post('/api/citas').set('Authorization', autorizacion).send(cuerpo);
  return sede ? peticion.set('X-Sede-Id', sede) : peticion;
}

function disponibilidad(
  query: Record<string, string> = consulta,
  autorizacion = recepcion,
  sede: string | null = SEDE_1,
) {
  const peticion = api.get('/api/disponibilidad').set('Authorization', autorizacion).query(query);
  return sede ? peticion.set('X-Sede-Id', sede) : peticion;
}

function urgencia(
  cuerpo: Record<string, unknown> = urgente,
  autorizacion = recepcion,
  sede: string | null = SEDE_1,
) {
  const peticion = api.post('/api/citas/urgencias').set('Authorization', autorizacion).send(cuerpo);
  return sede ? peticion.set('X-Sede-Id', sede) : peticion;
}

it('Acepta el 1800-01-01 en la disponibilidad de Bogotá sin ofrecer espacios pasados', async () => {
  const { body } = await disponibilidad({ ...consulta, fecha: '1800-01-01' }).expect(200);
  expect(body.espacios).toEqual([]);
});

it('Fechas extremas de disponibilidad: 9999-12-31 devuelve 400 DATOS_INVALIDOS en fecha', async () => {
  const { body } = await disponibilidad({ ...consulta, fecha: '9999-12-31' }).expect(400);
  expect(body).toMatchObject({
    ...invalido,
    detalles: [expect.objectContaining({ campo: 'fecha', problema: expect.any(String) })],
  });
});

it('Fecha histórica al agendar: devuelve 400 DATOS_INVALIDOS en inicio', async () => {
  const { body } = await reservar({ ...solicitud, inicio: '1800-01-01T10:00:00-05:00' }).expect(
    400,
  );
  expect(body).toMatchObject({
    ...invalido,
    detalles: [expect.objectContaining({ campo: 'inicio', problema: expect.any(String) })],
  });
});

it('Espacios cada 15 minutos, con la duración del servicio y sin ofrecer los pasados', async () => {
  await reservar({ ...solicitud, inicio: iso('09:00') }).expect(201);
  const { body } = await disponibilidad().expect(200);
  expect(body.duracionMin).toBe(30);
  expect(body.espacios.map((espacio: { inicio: string }) => espacio.inicio)).toEqual(
    [
      '08:15',
      '08:30',
      '09:30',
      '09:45',
      '10:00',
      '10:15',
      '10:30',
      '10:45',
      '11:00',
      '11:15',
      '11:30',
    ].map((hora) => iso(hora)),
  );
  expect(body.espacios[0]).toEqual({
    inicio: iso('08:15'),
    fin: iso('08:45'),
    veterinarioId: VETERINARIO,
    veterinarioNombre: VET_M0.nombre,
  });
});

it('Disponibilidad sin veterinario ordena por inicio y nombre y filtra sede, actividad y día', async () => {
  const inactivo = { ...VET_M0, veterinarioId: 'b46e757a-4712-4f8d-83ab-187f5b7dbaf5' };
  const martes = { ...VET_M0, veterinarioId: '6e36ec2a-6344-4950-928a-95bb71d7f976' };
  await horarios.reemplazarFranjas(CLINICA_A, inactivo, [FRANJA], 0, ahora);
  await horarios.reemplazarFranjas(CLINICA_A, martes, [{ ...FRANJA, diaSemana: 2 }], 0, ahora);
  await horarios.sincronizarVeterinarios(CLINICA_A, [VET_M0, OTRO_VETERINARIO, martes], ahora);
  const query = { fecha: FECHA_CITA, servicioId: SERVICIO_ID };
  const { body } = await disponibilidad(query).expect(200);
  expect(
    body.espacios
      .slice(0, 3)
      .map((e: { inicio: string; veterinarioNombre: string }) => [e.inicio, e.veterinarioNombre]),
  ).toEqual([
    [iso('08:15'), OTRO_VETERINARIO.nombre],
    [iso('08:15'), VET_M0.nombre],
    [iso('08:30'), OTRO_VETERINARIO.nombre],
  ]);
  expect(new Set(body.espacios.map((e: { veterinarioId: string }) => e.veterinarioId))).toEqual(
    new Set([VETERINARIO, OTRO_VETERINARIO.veterinarioId]),
  );
  await disponibilidad(query, recepcion, SEDE_2).expect(200, { duracionMin: 30, espacios: [] });
});

it('Agendar guarda la copia de M1, la zona, el instante y la auditoría', async () => {
  const { body } = await reservar({
    ...solicitud,
    inicio: '2026-12-21T15:00:00Z',
    motivo: 'Control',
    notas: 'En ayunas',
  }).expect(201);
  expect(body).toEqual({
    citaId: expect.any(String),
    estado: 'PROGRAMADA',
    inicio: iso('10:00'),
    fin: iso('10:30'),
    version: 1,
  });
  expect(citas.citas.get(body.citaId)).toMatchObject({
    clinicaId: CLINICA_A,
    sedeId: SEDE_1,
    usuarioId: USUARIO_1,
    zonaHoraria: 'America/Bogota',
    agendadaEn: ahora,
    ficha: FICHA_PACIENTE,
    servicio: { servicioId: SERVICIO_ID, ...SERVICIO_AGENDA },
    veterinario: VET_M0,
    motivo: 'Control',
    notas: 'En ayunas',
  });
  FICHA_PACIENTE.mascota.alertas[0].texto = 'Dato actualizado';
  try {
    expect(citas.citas.get(body.citaId)?.ficha.mascota.alertas[0].texto).toBe('Penicilina');
  } finally {
    FICHA_PACIENTE.mascota.alertas[0].texto = 'Penicilina';
  }
});

it('Doble reserva: una cita gana y la otra recibe HORARIO_OCUPADO', async () => {
  const respuestas = await Promise.all([
    reservar(),
    reservar({ ...solicitud, mascotaId: OTRA_MASCOTA_ID }, admin),
  ]);
  expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(respuestas.find((r) => r.status === 409)?.body).toMatchObject({
    codigoError: 'HORARIO_OCUPADO',
    mensaje: 'El veterinario ya tiene una cita que se cruza con ese espacio.',
  });
  expect(citas.citas.size).toBe(1);
});

it('Fuera de horario: la veterinaria no atiende el sábado', async () => {
  await reservar({ ...solicitud, inicio: iso('10:00', '2026-12-26') })
    .expect(409)
    .expect(({ body }) => expect(body).toMatchObject(fuera));
});

it('Bloqueo: la cita se rechaza y el espacio deja de ofrecerse', async () => {
  await horarios.agregarBloqueo(CLINICA_A, USUARIO_1, {
    veterinarioId: VETERINARIO,
    inicio: fechaCita('10:15'),
    fin: fechaCita('10:30'),
    motivo: 'PERMISO',
  });
  await reservar()
    .expect(409)
    .expect(({ body }) => expect(body).toMatchObject(fuera));
  const { body } = await disponibilidad().expect(200);
  expect(body.espacios.map((e: { inicio: string }) => e.inicio)).not.toContain(iso('10:00'));
  expect(body.espacios.map((e: { inicio: string }) => e.inicio)).toContain(iso('10:30'));
});

it('Mascota fallecida: rechaza la cita programada y la urgencia', async () => {
  pacientes.obtenerFicha.mockResolvedValue({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, estado: 'FALLECIDA' },
  });
  await reservar()
    .expect(409)
    .expect(({ body }) => expect(body).toMatchObject(fallecida));
  await urgencia()
    .expect(409)
    .expect(({ body }) => expect(body).toMatchObject(fallecida));
  expect(citas.citas.size).toBe(0);
});

it.each([
  ['RECEPCIONISTA', recepcion],
  ['VETERINARIO', veterinario],
  ['ADMIN_CLINICA', admin],
])('Urgencia: %s puede registrar sin veterinario en un sábado', async (_rol, autorizacion) => {
  ahora = fechaCita('22:05', '2026-12-26');
  const { body } = await urgencia(urgente, autorizacion).expect(201);
  expect(body).toEqual({
    citaId: expect.any(String),
    tipo: 'URGENCIA',
    estado: 'EN_SALA',
    version: 1,
  });
  expect(citas.citas.get(body.citaId)).toMatchObject({
    inicio: ahora,
    fin: ahora,
    llegadaEn: ahora,
    agendadaEn: ahora,
    tipo: 'URGENCIA',
    estado: 'EN_SALA',
    servicio: null,
    veterinario: null,
    motivo: urgente.motivo,
  });
  expect(pacientes.obtenerServicio).not.toHaveBeenCalled();
});

it('Urgencia asignada pasa fuera de horario y no ocupa espacios de citas programadas', async () => {
  const antes = fechaCita('07:05');
  ahora = antes;
  const { body } = await urgencia({ ...urgente, veterinarioId: VETERINARIO }).expect(201);
  expect(citas.citas.get(body.citaId)).toMatchObject({
    inicio: antes,
    fin: antes,
    llegadaEn: antes,
  });
  ahora = fechaCita('10:00');
  await urgencia({ ...urgente, veterinarioId: VETERINARIO }).expect(201);
  const libres = await disponibilidad().expect(200);
  expect(libres.body.espacios).toContainEqual(expect.objectContaining({ inicio: iso('10:00') }));
  await reservar().expect(201);
  await urgencia({ ...urgente, veterinarioId: VETERINARIO }).expect(201);
});

it('CITAS_EN_BLOQUEO incluye una urgencia justo en el inicio del bloqueo', async () => {
  ahora = fechaCita('10:05');
  const { body } = await urgencia({ ...urgente, veterinarioId: VETERINARIO }).expect(201);
  await api
    .post('/admin/bloqueos')
    .set('Authorization', admin)
    .send({
      veterinarioId: VETERINARIO,
      inicio: iso('10:05'),
      fin: iso('12:00'),
      motivo: 'PERMISO',
    })
    .expect(409)
    .expect(({ body: error }) =>
      expect(error).toMatchObject({
        codigoError: 'CITAS_EN_BLOQUEO',
        citas: [{ citaId: body.citaId, inicio: iso('10:05'), mascotaNombre: 'Luna' }],
      }),
    );
});

it('El cambio de franjas informa la cita programada que deja fuera', async () => {
  const { body } = await reservar().expect(201);
  await api
    .put(`/admin/veterinarios/${VETERINARIO}/franjas`)
    .set('Authorization', admin)
    .send({ franjas: [{ ...FRANJA, horaFin: '10:00' }], version: 1 })
    .expect(200, {
      version: 2,
      citasFueraDeHorario: [{ citaId: body.citaId, inicio: iso('10:00'), mascotaNombre: 'Luna' }],
    });
});

it('M1 caído: responde 424 y la urgencia se registra después de recuperarse', async () => {
  pacientes.obtenerFicha.mockRejectedValueOnce(
    new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
  );
  await urgencia()
    .expect(424)
    .expect(({ body }) => expect(body).toMatchObject(caido));
  expect(citas.citas.size).toBe(0);
  await urgencia().expect(201);
  pacientes.obtenerServicio.mockRejectedValueOnce(
    new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
  );
  await disponibilidad()
    .expect(424)
    .expect(({ body }) => expect(body).toMatchObject(caido));
});

it('Servicio no agendable: rechaza consultar y agendar', async () => {
  pacientes.obtenerServicio.mockResolvedValue({ ...SERVICIO_AGENDA, agendable: false });
  await reservar()
    .expect(409)
    .expect(({ body }) => expect(body).toMatchObject(noAgendable));
  await disponibilidad()
    .expect(409)
    .expect(({ body }) => expect(body).toMatchObject(noAgendable));
});

it('En el pasado: son las 11:00 y no se agenda a las 10:00', async () => {
  ahora = fechaCita('11:00');
  await reservar()
    .expect(400)
    .expect(({ body }) =>
      expect(body).toMatchObject({
        codigoError: 'CITA_EN_EL_PASADO',
        mensaje: 'No se agenda en una hora que ya pasó.',
      }),
    );
});

it('Mascota ocupada: rechaza el cruce con otro veterinario aunque el espacio esté libre', async () => {
  await reservar().expect(201);
  await reservar({
    ...solicitud,
    veterinarioId: OTRO_VETERINARIO.veterinarioId,
    inicio: iso('10:15'),
  })
    .expect(409)
    .expect(({ body }) =>
      expect(body).toMatchObject({
        codigoError: 'MASCOTA_CON_CITA_EN_ESE_HORARIO',
        mensaje: 'La mascota ya tiene una cita que se cruza con ese espacio.',
      }),
    );
});

it('La cita no cabe: el inicio es válido pero el fin rebasa la franja', async () => {
  await reservar({ ...solicitud, inicio: iso('11:45') })
    .expect(409)
    .expect(({ body }) => expect(body).toMatchObject(fuera));
});

it('Franjas seguidas: ofrece y agenda 11:45–12:15 al cruzar el límite de las dos franjas', async () => {
  await horarios.reemplazarFranjas(
    CLINICA_A,
    VET_M0,
    [FRANJA, { ...FRANJA, horaInicio: '12:00', horaFin: '14:00' }],
    1,
    ahora,
  );
  const { body } = await disponibilidad().expect(200);
  expect(body.espacios).toContainEqual(
    expect.objectContaining({ inicio: iso('11:45'), fin: iso('12:15') }),
  );
  await reservar({ ...solicitud, inicio: iso('11:45') })
    .expect(201)
    .expect(({ body: cita }) =>
      expect(cita).toMatchObject({ inicio: iso('11:45'), fin: iso('12:15') }),
    );
});

it('Aislamiento por clínica aunque la cita, la sede y los identificadores de M1 coincidan', async () => {
  const otraClinica = token(['RECEPCIONISTA'], CLINICA_B);
  await reservar().expect(201);
  await reservar(solicitud, otraClinica)
    .expect(404)
    .expect(({ body }) => expect(body).toMatchObject(faltaVet));
  await urgencia({ ...urgente, veterinarioId: VETERINARIO }, otraClinica).expect(404);
  await horarios.reemplazarFranjas(CLINICA_B, VET_M0, [FRANJA], 0, ahora);
  const { body } = await disponibilidad(consulta, otraClinica).expect(200);
  expect(body.espacios).toContainEqual(expect.objectContaining({ inicio: iso('10:00') }));
  await reservar(solicitud, otraClinica).expect(201);
  expect([...citas.citas.values()].map((cita) => cita.clinicaId)).toEqual([CLINICA_A, CLINICA_B]);
});

it('Valida sede y rol en las tres rutas y el veterinario asignado en la sede activa', async () => {
  for (const hacer of [reservar, disponibilidad, urgencia]) {
    for (const sede of [null, CLINICA_B]) {
      await hacer(undefined, recepcion, sede)
        .expect(403)
        .expect(({ body }) => expect(body.codigoError).toBe('SEDE_NO_PERMITIDA'));
    }
    await hacer(undefined, token(['CAJERO']))
      .expect(403)
      .expect(({ body }) => expect(body.codigoError).toBe('PROHIBIDO'));
  }
  await reservar(solicitud, veterinario).expect(403);
  await disponibilidad(consulta, veterinario).expect(403);
  await reservar(solicitud, recepcion, SEDE_2)
    .expect(404)
    .expect(({ body }) => expect(body).toMatchObject(faltaVet));
  await urgencia({ ...urgente, veterinarioId: VETERINARIO }, veterinario, SEDE_2)
    .expect(404)
    .expect(({ body }) => expect(body).toMatchObject(faltaVet));
  await horarios.sincronizarVeterinarios(CLINICA_A, [OTRO_VETERINARIO], ahora);
  await urgencia({ ...urgente, veterinarioId: VETERINARIO }).expect(404);
});

it.each([
  ['mascotaId', 'inválido'],
  ['servicioId', 'inválido'],
  ['veterinarioId', 'inválido'],
  ['veterinarioId', null],
  ['campoAdicional', true],
  ['inicio', 123],
  ['inicio', '2026-12-21T10:00:00'],
  ['inicio', iso('10:01')],
  ['inicio', '2026-12-21T10:00:30-05:00'],
  ['inicio', '2026-12-21T10:00:00.001-05:00'],
  ['motivo', 'x'.repeat(501)],
  ['notas', 'x'.repeat(501)],
])('Valida la entrada de la cita: %s (%p)', async (campo, valor) => {
  await reservar({ ...solicitud, [campo]: valor })
    .expect(400)
    .expect(({ body }) => {
      expect(body).toMatchObject(invalido);
      expect(body.detalles).toContainEqual(expect.objectContaining({ campo }));
    });
  expect(pacientes.obtenerFicha).not.toHaveBeenCalled();
});

it('Rechaza el carácter nulo en las notas antes de agendar la cita', async () => {
  await reservar({ ...solicitud, notas: 'Revisar\u0000 al paciente' })
    .expect(400)
    .expect(({ body }) => {
      expect(body).toMatchObject({
        ...invalido,
        detalles: [{ campo: 'notas', problema: 'No puede contener el carácter nulo.' }],
      });
    });
  expect(pacientes.obtenerFicha).not.toHaveBeenCalled();
  expect(pacientes.obtenerServicio).not.toHaveBeenCalled();
  expect(citas.citas.size).toBe(0);
});

it('Rechaza un veterinarioId vacío en la consulta de disponibilidad', async () => {
  await disponibilidad({ ...consulta, veterinarioId: '' })
    .expect(400)
    .expect(({ body }) => {
      expect(body).toMatchObject(invalido);
      expect(body.detalles).toContainEqual(expect.objectContaining({ campo: 'veterinarioId' }));
    });
  expect(pacientes.obtenerServicio).not.toHaveBeenCalled();
});

it.each([
  ['campoAdicional', true],
  ['motivo', ''],
  ['motivo', '     '],
])('Rechaza la entrada de urgencia con %s (%p)', async (campo, valor) => {
  await urgencia({ ...urgente, [campo]: valor })
    .expect(400)
    .expect(({ body }) => {
      expect(body).toMatchObject(invalido);
      expect(body.detalles).toContainEqual(expect.objectContaining({ campo }));
    });
  expect(pacientes.obtenerFicha).not.toHaveBeenCalled();
});

it('Valida la consulta y la urgencia y acepta el límite de 500 caracteres', async () => {
  for (const query of [
    { ...consulta, fecha: '2026-02-30' },
    { ...consulta, veterinarioId: 'x' },
    { ...consulta, servicioId: 'x' },
  ]) {
    await disponibilidad(query)
      .expect(400)
      .expect(({ body }) => expect(body).toMatchObject(invalido));
  }
  for (const cuerpo of [
    { ...urgente, mascotaId: 'x' },
    { ...urgente, veterinarioId: 'x' },
    { ...urgente, motivo: 'x'.repeat(501) },
  ]) {
    await urgencia(cuerpo)
      .expect(400)
      .expect(({ body }) => expect(body).toMatchObject(invalido));
  }
  await reservar({ ...solicitud, motivo: 'x'.repeat(500), notas: 'y'.repeat(500) }).expect(201);
  await urgencia({ ...urgente, motivo: 'x'.repeat(500) }).expect(201);
});

it('Conserva los mensajes de mascota inexistente y servicio archivado', async () => {
  pacientes.obtenerFicha
    .mockRejectedValueOnce(new MascotaNoEncontradaError())
    .mockRejectedValueOnce(new MascotaNoEncontradaError());
  const errorMascota = {
    codigoError: 'MASCOTA_NO_ENCONTRADA',
    mensaje: 'La mascota no existe en la clínica.',
  };
  await reservar()
    .expect(404)
    .expect(({ body }) => expect(body).toMatchObject(errorMascota));
  await urgencia()
    .expect(404)
    .expect(({ body }) => expect(body).toMatchObject(errorMascota));
  pacientes.obtenerServicio.mockRejectedValue(new ServicioNoEncontradoError());
  const errorServicio = {
    codigoError: 'SERVICIO_NO_ENCONTRADO',
    mensaje: 'El servicio no existe o está archivado.',
  };
  await reservar()
    .expect(404)
    .expect(({ body }) => expect(body).toMatchObject(errorServicio));
  await disponibilidad()
    .expect(404)
    .expect(({ body }) => expect(body).toMatchObject(errorServicio));
});

it('OpenAPI documenta roles, sede, respuestas y errores de las tres rutas', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  for (const operacion of [
    body.paths['/api/disponibilidad'].get,
    body.paths['/api/citas'].post,
    body.paths['/api/citas/urgencias'].post,
  ]) {
    expect(operacion.parameters).toContainEqual(
      expect.objectContaining({ name: 'X-Sede-Id', required: true }),
    );
    expect(operacion.description).toContain('RECEPCIONISTA, ADMIN_CLINICA');
    expect(operacion.responses).toHaveProperty('424.description', 'PACIENTES_NO_DISPONIBLE');
  }
  expect(body.paths['/api/citas/urgencias'].post.description).toContain('VETERINARIO');
});
