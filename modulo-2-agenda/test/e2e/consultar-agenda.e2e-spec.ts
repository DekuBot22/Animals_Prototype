// Feature M2-006
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { EstadoAgenda } from '../../src/domain/model/citas/agenda';
import { citaProgramada, citaUrgente } from '../../src/domain/model/citas/cita';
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
import {
  CitasEnMemoria,
  FECHA_CITA,
  OTRO_VETERINARIO,
  fechaCita,
  transaccionEnMemoria,
} from '../support/citas';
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
const almacenamiento = new CitasEnMemoria();
const horarios = new HorariosEnMemoria();
let app: NestExpressApplication;
let api: ReturnType<typeof request>;

const tercero = {
  ...VET_M0,
  veterinarioId: '1659b6e1-356f-4ddd-ae1e-2e82de8ab803',
  nombre: 'Dra. Gil',
};
const veterinarios = [VET_M0, OTRO_VETERINARIO, tercero];
const hoy = { desde: FECHA_CITA, hasta: FECHA_CITA };
const ahora = fechaCita('07:00');
const servicio = { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID, agendable: true };
const datos = {
  clinicaId: CLINICA_A,
  sedeId: SEDE_1,
  usuarioId: USUARIO_1,
  zonaHoraria: 'America/Bogota',
  agendadaEn: ahora,
  ficha: FICHA_PACIENTE,
  motivo: 'Control',
  notas: 'Traer resultados',
};
const invalido = {
  codigoError: 'DATOS_INVALIDOS',
  mensaje: 'Uno o más datos no cumplen las reglas; revise los campos marcados.',
};
const noEncontrada = {
  codigoError: 'CITA_NO_ENCONTRADA',
  mensaje: 'La cita no existe en la clínica.',
};

function token(roles = ['RECEPCIONISTA'], clinicaId = CLINICA_A, sedes = [SEDE_1]) {
  return `Bearer ${firmarToken(par, claimsBase({ roles, clinicaId, sedes, zonaHoraria: datos.zonaHoraria }))}`;
}
const recepcion = token();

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
    .useValue(almacenamiento)
    .overrideProvider(HORARIOS_REPOSITORY)
    .useValue(horarios)
    .overrideProvider(PACIENTES_PORT)
    .useValue({
      obtenerFicha: async (mascotaId: string) => ({
        ...FICHA_PACIENTE,
        mascota: { ...FICHA_PACIENTE.mascota, mascotaId },
      }),
      obtenerServicio: async () => servicio,
    })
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
  almacenamiento.citas.clear();
  almacenamiento.estadosAgenda.clear();
  horarios.limpiar();
  await Promise.all(
    veterinarios.map((vet) => horarios.reemplazarFranjas(CLINICA_A, vet, [FRANJA], 0, ahora)),
  );
});

function lista(
  consulta: Record<string, string> = hoy,
  autorizacion = recepcion,
  sede: string | null = SEDE_1,
) {
  const solicitud = api.get('/api/citas').set('Authorization', autorizacion).query(consulta);
  return sede ? solicitud.set('X-Sede-Id', sede) : solicitud;
}

function detalle(citaId: string, autorizacion = recepcion) {
  return api.get(`/api/citas/${citaId}`).set('Authorization', autorizacion);
}

function sembrar({
  id = randomUUID(),
  inicio = fechaCita('10:00'),
  vet = VET_M0,
  clinicaId = CLINICA_A,
  sedeId = SEDE_1,
  estado,
}: {
  id?: string;
  inicio?: Date;
  vet?: typeof VET_M0;
  clinicaId?: string;
  sedeId?: string;
  estado?: EstadoAgenda;
} = {}) {
  almacenamiento.citas.set(
    id,
    citaProgramada({ ...datos, clinicaId, sedeId }, inicio, vet, servicio),
  );
  if (estado) almacenamiento.estadosAgenda.set(id, estado);
  return id;
}

it('Agenda del día: trae los tres veterinarios, todas sus citas y sus estados', async () => {
  const ids = [
    sembrar({ vet: tercero, inicio: fechaCita('09:00'), estado: 'ATENDIDA' }),
    sembrar({ vet: VET_M0, estado: 'PROGRAMADA' }),
    sembrar({ vet: OTRO_VETERINARIO, inicio: fechaCita('11:00'), estado: 'CANCELADA' }),
  ];
  const { body } = await lista().expect(200);
  expect(body.items.map((cita: { citaId: string }) => cita.citaId)).toEqual(ids);
  expect(body.items).toMatchObject([
    { estado: 'ATENDIDA', veterinario: { nombre: tercero.nombre, activo: true } },
    { estado: 'PROGRAMADA', veterinario: { nombre: VET_M0.nombre, activo: true } },
    { estado: 'CANCELADA', veterinario: { nombre: OTRO_VETERINARIO.nombre, activo: true } },
  ]);
  expect(body.franjas).toHaveLength(3);
  expect(body.veterinarios).toEqual(
    veterinarios.map(({ veterinarioId, nombre }) => ({ veterinarioId, nombre, activo: true })),
  );
});

it('Dos citas agendadas por la ruta de alta aparecen en la consulta de ese día', async () => {
  const ids = [];
  for (const [mascotaId, inicio] of [
    [MASCOTA_ID, fechaCita('09:00')],
    [OTRA_MASCOTA_ID, fechaCita('10:00')],
  ] as const) {
    const { body } = await api
      .post('/api/citas')
      .set('Authorization', recepcion)
      .set('X-Sede-Id', SEDE_1)
      .send({
        mascotaId,
        veterinarioId: VET_M0.veterinarioId,
        servicioId: SERVICIO_ID,
        inicio: inicio.toISOString(),
      })
      .expect(201);
    ids.push(body.citaId);
  }
  const { body } = await lista().expect(200);
  expect(body.items.map((cita: { citaId: string }) => cita.citaId)).toEqual(ids);
});

it('Agenda propia: con veterinarioId ve sus citas y puede consultar otro veterinario o todos', async () => {
  const propio = sembrar();
  const ajeno = sembrar({ vet: OTRO_VETERINARIO, inicio: fechaCita('11:00') });
  const veterinario = token(['VETERINARIO']);
  const propia = await lista(
    { ...hoy, veterinarioId: VET_M0.veterinarioId.toUpperCase() },
    veterinario,
  ).expect(200);
  expect(propia.body.items).toMatchObject([{ citaId: propio }]);
  expect(propia.body.franjas).toMatchObject([{ veterinarioId: VET_M0.veterinarioId }]);
  const otra = await lista(
    { ...hoy, veterinarioId: OTRO_VETERINARIO.veterinarioId },
    veterinario,
  ).expect(200);
  expect(otra.body.items).toMatchObject([{ citaId: ajeno }]);
  const todas = await lista(hoy, veterinario).expect(200);
  expect(todas.body.items).toMatchObject([{ citaId: propio }, { citaId: ajeno }]);
});

it('Otra sede: la sede ajena al token y la cabecera ausente se rechazan', async () => {
  for (const sede of [SEDE_2, null]) {
    await lista(hoy, recepcion, sede)
      .expect(403)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          codigoError: 'SEDE_NO_PERMITIDA',
          mensaje: 'No tiene acceso a la sede seleccionada.',
        });
      });
  }
});

it('Filtra por la sede activa incluso si ambas sedes están permitidas', async () => {
  const a = sembrar();
  const b = sembrar({ sedeId: SEDE_2 });
  const ambas = token(['ADMIN_CLINICA'], CLINICA_A, [SEDE_1, SEDE_2]);
  expect((await lista(hoy, ambas, SEDE_1).expect(200)).body.items).toMatchObject([{ citaId: a }]);
  expect((await lista(hoy, ambas, SEDE_2).expect(200)).body.items).toMatchObject([{ citaId: b }]);
});

it('Filtra por estado y desempata por citaId cuando el inicio coincide', async () => {
  const primero = '11111111-1aa1-4111-8111-111111111111';
  const segundo = '22222222-2aa2-4222-8222-222222222222';
  sembrar({ id: segundo, estado: 'NO_ASISTIO' });
  sembrar({ id: primero, estado: 'NO_ASISTIO' });
  sembrar();
  const { body } = await lista({ ...hoy, estado: 'NO_ASISTIO' }).expect(200);
  expect(body.items).toMatchObject([{ citaId: primero }, { citaId: segundo }]);
});

it('Aísla citas, franjas y bloqueos de otra clínica aunque coincida la sede', async () => {
  const propia = sembrar();
  sembrar({ clinicaId: CLINICA_B });
  await horarios.reemplazarFranjas(CLINICA_B, VET_M0, [FRANJA], 0, ahora);
  await horarios.agregarBloqueo(CLINICA_B, USUARIO_1, {
    veterinarioId: VET_M0.veterinarioId,
    inicio: fechaCita('11:00'),
    fin: fechaCita('12:00'),
    motivo: 'PERMISO',
  });
  const { body } = await lista().expect(200);
  expect(body.items).toMatchObject([{ citaId: propia }]);
  expect(body.franjas).toHaveLength(3);
  expect(body.bloqueos).toEqual([]);
});

it('Detalle: entrega la copia de mascota, alertas, tutor, servicio, veterinario, horario y estado sin cabecera de sede', async () => {
  const id = sembrar({ sedeId: SEDE_2 });
  const ambas = token(['RECEPCIONISTA'], CLINICA_A, [SEDE_1, SEDE_2]);
  const { body } = await detalle(id, ambas).expect(200);
  expect(body).toEqual({
    citaId: id,
    tipo: 'PROGRAMADA',
    estado: 'PROGRAMADA',
    inicio: '2026-12-21T10:00:00-05:00',
    fin: '2026-12-21T10:30:00-05:00',
    mascota: {
      mascotaId: MASCOTA_ID,
      nombre: FICHA_PACIENTE.mascota.nombre,
      especie: FICHA_PACIENTE.mascota.especie.nombre,
      alertas: FICHA_PACIENTE.mascota.alertas,
    },
    tutor: {
      tutorId: FICHA_PACIENTE.tutor.tutorId,
      nombre: FICHA_PACIENTE.tutor.nombre,
      email: FICHA_PACIENTE.tutor.email,
      telefono: FICHA_PACIENTE.tutor.telefono,
    },
    servicio: { servicioId: SERVICIO_ID, nombre: servicio.nombre },
    veterinario: { veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre, activo: true },
    motivo: datos.motivo,
    notas: datos.notas,
    llegadaEn: null,
    version: 1,
  });
});

it('Aislamiento del detalle: devuelve 404 para una cita de una sede fuera del token', async () => {
  const id = sembrar({ sedeId: SEDE_2 });
  const { body } = await detalle(id).expect(404);
  expect(body).toMatchObject(noEncontrada);
});

it('Aislamiento del detalle: devuelve 404 para el id de una cita de otra clínica', async () => {
  const id = sembrar({ clinicaId: CLINICA_B });
  const { body } = await detalle(id).expect(404);
  expect(body).toMatchObject(noEncontrada);
  await detalle(id, token(['VETERINARIO'], CLINICA_B)).expect(200);
});

it.each([
  ['UUID inexistente', '00000000-0000-4000-8000-000000000000'],
  ['id mal formado', 'invalido'],
])('Detalle devuelve 404 CITA_NO_ENCONTRADA para %s', async (_, id) => {
  const { body } = await detalle(id).expect(404);
  expect(body).toMatchObject(noEncontrada);
});

it('Máximo 31 días: 31 fechas locales incluidas pasan y 32 se rechazan', async () => {
  const id = sembrar({ inicio: fechaCita('20:00', '2026-12-31') });
  const { body } = await lista({ desde: '2026-12-01', hasta: '2026-12-31' }).expect(200);
  expect(body.items).toMatchObject([{ citaId: id }]);
  expect(
    (await lista({ desde: '2026-12-01', hasta: '2027-01-01' }).expect(400)).body,
  ).toMatchObject(invalido);
});

it('Acepta desde el 1800-01-01 en la agenda de Bogotá', async () => {
  const { body } = await lista({ desde: '1800-01-01', hasta: '1800-01-02' }).expect(200);
  expect(body.items).toEqual([]);
});

it.each([
  ['desde', '2011-12-30', '2011-12-31', 'Pacific/Apia'],
  ['hasta', '9999-12-30', '9999-12-31', 'America/Bogota'],
])(
  'Fechas extremas de la agenda: %s devuelve 400 DATOS_INVALIDOS',
  async (campo, desde, hasta, zonaHoraria) => {
    const autorizacion = `Bearer ${firmarToken(par, claimsBase({ zonaHoraria }))}`;
    const { body } = await lista({ desde, hasta }, autorizacion).expect(400);
    expect(body).toMatchObject({
      ...invalido,
      detalles: [expect.objectContaining({ campo, problema: expect.any(String) })],
    });
  },
);

it('Horas en la zona de la clínica: incluye las 20:00 locales aunque en UTC ya sea el día siguiente', async () => {
  const apertura = sembrar({ inicio: fechaCita('00:00') });
  const noche = sembrar({ inicio: fechaCita('20:00') });
  sembrar({ inicio: fechaCita('23:45', '2026-12-20') });
  sembrar({ inicio: fechaCita('00:00', '2026-12-22') });
  const { body } = await lista().expect(200);
  expect(body.items).toMatchObject([
    { citaId: apertura, inicio: '2026-12-21T00:00:00-05:00' },
    { citaId: noche, inicio: '2026-12-21T20:00:00-05:00', fin: '2026-12-21T20:30:00-05:00' },
  ]);
});

it('Marca al veterinario inactivo en lista y detalle, aun sin franjas en la sede', async () => {
  const id = sembrar();
  await horarios.quitarFranjas(CLINICA_A, VET_M0.veterinarioId, 1);
  await horarios.sincronizarVeterinarios(CLINICA_A, [tercero, OTRO_VETERINARIO], ahora);
  const { body } = await lista().expect(200);
  expect(body.items).toMatchObject([
    { citaId: id, veterinario: { activo: false, nombre: VET_M0.nombre } },
  ]);
  expect((await detalle(id).expect(200)).body.veterinario).toMatchObject({ activo: false });
});

it('Incluye al veterinario inactivo con franja aunque no tenga citas en el rango', async () => {
  sembrar({ inicio: fechaCita('10:00', '2026-12-20') });
  await horarios.sincronizarVeterinarios(CLINICA_A, [tercero, OTRO_VETERINARIO], ahora);
  const { veterinarioId, nombre } = VET_M0;
  const { body } = await lista({ ...hoy, veterinarioId }).expect(200);
  expect(body.items).toEqual([]);
  expect(body.franjas).toHaveLength(1);
  expect(body.veterinarios).toEqual([{ veterinarioId, nombre, activo: false }]);
});

it('Incluye urgencias sin veterinario y las excluye al filtrar por uno', async () => {
  const id = randomUUID();
  const instante = fechaCita('10:00');
  almacenamiento.citas.set(id, citaUrgente({ ...datos, agendadaEn: instante }, null));
  const asignada = sembrar({ inicio: fechaCita('09:00') });
  const { body } = await lista().expect(200);
  expect(body.items).toMatchObject([
    { citaId: asignada },
    {
      citaId: id,
      tipo: 'URGENCIA',
      estado: 'EN_SALA',
      inicio: '2026-12-21T10:00:00-05:00',
      fin: '2026-12-21T10:00:00-05:00',
      servicio: null,
      veterinario: null,
    },
  ]);
  expect((await detalle(id).expect(200)).body.llegadaEn).toBe('2026-12-21T10:00:00-05:00');
  expect(
    (await lista({ ...hoy, veterinarioId: VET_M0.veterinarioId }).expect(200)).body.items,
  ).toMatchObject([{ citaId: asignada }]);
});

it('El fondo incluye solo franjas de la sede y bloqueos cruzados de sus veterinarios', async () => {
  await horarios.reemplazarFranjas(
    CLINICA_A,
    VET_M0,
    [FRANJA, { ...FRANJA, sedeId: SEDE_2, horaInicio: '13:00', horaFin: '14:00' }],
    1,
    ahora,
  );
  await horarios.reemplazarFranjas(CLINICA_A, tercero, [{ ...FRANJA, sedeId: SEDE_2 }], 1, ahora);
  const bloquear = (vet: typeof VET_M0, inicio: Date, fin: Date) =>
    horarios.agregarBloqueo(CLINICA_A, USUARIO_1, {
      veterinarioId: vet.veterinarioId,
      inicio,
      fin,
      motivo: 'PERMISO',
    });
  const parcial = await bloquear(VET_M0, fechaCita('23:30', '2026-12-20'), fechaCita('01:00'));
  const otro = await bloquear(OTRO_VETERINARIO, fechaCita('08:00'), fechaCita('09:00'));
  await bloquear(tercero, fechaCita('08:00'), fechaCita('09:00'));
  await bloquear(VET_M0, fechaCita('23:00', '2026-12-20'), fechaCita('00:00'));
  await bloquear(VET_M0, fechaCita('00:00', '2026-12-22'), fechaCita('02:00', '2026-12-22'));

  const { body } = await lista().expect(200);
  expect(body.bloqueos).toMatchObject([{ bloqueoId: parcial }, { bloqueoId: otro }]);
  expect(body.franjas).toHaveLength(2);
  expect(body.veterinarios.map((vet: { veterinarioId: string }) => vet.veterinarioId)).toEqual([
    VET_M0.veterinarioId,
    OTRO_VETERINARIO.veterinarioId,
  ]);
  const filtrada = await lista({ ...hoy, veterinarioId: VET_M0.veterinarioId }).expect(200);
  expect(filtrada.body.bloqueos).toEqual([
    {
      bloqueoId: parcial,
      veterinarioId: VET_M0.veterinarioId,
      inicio: '2026-12-20T23:30:00-05:00',
      fin: '2026-12-21T01:00:00-05:00',
      motivo: 'PERMISO',
    },
  ]);
  expect(filtrada.body.franjas).toEqual([
    { veterinarioId: VET_M0.veterinarioId, diaSemana: 1, horaInicio: '08:00', horaFin: '12:00' },
  ]);
});

it.each([
  ['fecha inexistente', { ...hoy, desde: '2026-02-30' }],
  ['hasta anterior a desde', { ...hoy, hasta: '2026-12-20' }],
  ['veterinarioId no UUID', { ...hoy, veterinarioId: 'invalido' }],
  ['veterinarioId vacío', { ...hoy, veterinarioId: '' }],
  ['estado fuera de lista', { ...hoy, estado: 'RESERVADA' }],
  ['estado vacío', { ...hoy, estado: '' }],
  ['desde faltante', { hasta: hoy.hasta }],
  ['hasta faltante', { desde: hoy.desde }],
  ['parámetro extra', { ...hoy, clinicaId: CLINICA_B }],
] as const)('Valida %s con el mensaje estándar', async (_, consulta) => {
  const { body } = await lista(consulta).expect(400);
  expect(body).toMatchObject(invalido);
  expect(body.detalles.length).toBeGreaterThan(0);
});

it('Autoriza a los roles de agenda y rechaza a CAJERO en lista y detalle', async () => {
  const id = sembrar();
  const cajero = token(['CAJERO']);
  await lista(hoy, cajero).expect(403);
  await detalle(id, cajero).expect(403);
  await lista(hoy, token(['ADMIN_CLINICA'])).expect(200);
  await detalle(id, token(['ADMIN_CLINICA'])).expect(200);
  await api.get('/api/citas').query(hoy).expect(401);
});

it('OpenAPI documenta roles, filtros, sede obligatoria solo en lista, ejemplos y errores', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  const listar = body.paths['/api/citas'].get;
  const ver = body.paths['/api/citas/{citaId}'].get;
  expect(listar.description).toContain('RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA');
  expect(listar.parameters).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'X-Sede-Id', in: 'header', required: true }),
      expect.objectContaining({ name: 'desde', in: 'query', required: true }),
      expect.objectContaining({ name: 'hasta', in: 'query', required: true }),
      expect.objectContaining({ name: 'veterinarioId', in: 'query', required: false }),
      expect.objectContaining({ name: 'estado', in: 'query', required: false }),
    ]),
  );
  expect(ver.parameters.some((p: { name: string }) => p.name === 'X-Sede-Id')).toBe(false);
  expect(listar.responses['400'].description).toBe('DATOS_INVALIDOS');
  expect(ver.responses['404'].description).toBe('CITA_NO_ENCONTRADA');
  expect(listar.responses['200'].content['application/json'].schema.example.items).toHaveLength(1);
  expect(listar.responses['200'].content['application/json'].schema.example.veterinarios).toEqual([
    expect.objectContaining({ veterinarioId: expect.any(String), activo: true }),
  ]);
  expect(ver.responses['200'].content['application/json'].schema.example.version).toBe(1);
});
