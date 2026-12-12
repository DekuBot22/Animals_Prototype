// Feature M2-013
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { JaulaDelTablero } from '../../src/domain/model/hospitalizacion/tablero';
import { calcularDesplazamiento, crearPagina } from '../../src/domain/model/shared/paginacion';
import {
  CONSULTA_HOSPITALIZACION_REPOSITORY,
  type ConsultaHospitalizacionRepositoryPort,
  type DetalleHospitalizacion,
} from '../../src/domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../src/infrastructure/config/horarios.module';
import {
  AHORA_TABLERO,
  ESTANCIA_ID,
  ESTANCIA_TABLERO,
  JAULA_ID,
  TRAMO_TABLERO,
} from '../support/tablero-hospitalizacion';
import {
  claimsBase,
  CLINICA_A,
  firmarToken,
  generarParRsa,
  SEDE_1,
  SEDE_2,
} from '../support/tokens';

const RUTA_TABLERO = '/api/hospitalizacion/tablero';
const RUTA_HISTORIAL = '/api/hospitalizaciones';
const RUTA_DETALLE = RUTA_HISTORIAL + '/' + ESTANCIA_ID;
const PACIENTES = 'https://pacientes.example.com';
const SEDE_AJENA = randomUUID();
const CLINICA_AJENA = randomUUID();
const estanciaPrincipal = { ...ESTANCIA_TABLERO, clinicaId: CLINICA_A };
const par = generarParRsa();
const entorno = { ...process.env };
const token = (extra: Parameters<typeof claimsBase>[0] = {}) =>
  'Bearer ' +
  firmarToken(par, claimsBase({ roles: ['VETERINARIO'], sedes: [SEDE_1, SEDE_2], ...extra }));

let app: NestExpressApplication;
let api: ReturnType<typeof request>;
let jaulas: JaulaDelTablero[];
let estancias: (DetalleHospitalizacion & { clinicaId: string })[];
const memoria: ConsultaHospitalizacionRepositoryPort = {
  tablero: async (clinica, sede) => (clinica === CLINICA_A && sede === SEDE_1 ? jaulas : []),
  detalle: async (clinica, id) =>
    estancias.find(
      (estancia) => estancia.clinicaId === clinica && estancia.hospitalizacionId === id,
    ) ?? null,
  historial: async (clinica, filtros) => {
    const items = estancias.filter(
      (estancia) =>
        estancia.clinicaId === clinica &&
        filtros.sedes.includes(estancia.sedeId) &&
        (!filtros.estado || estancia.estado === filtros.estado) &&
        (!filtros.finExclusivo || estancia.ingresoEn < filtros.finExclusivo) &&
        (!filtros.inicio ||
          estancia.estado === 'ACTIVA' ||
          (estancia.altaEn && estancia.altaEn >= filtros.inicio)),
    );
    const desde = calcularDesplazamiento(filtros);
    return crearPagina(
      items.slice(desde, desde + filtros.tamanoPagina).map((estancia) => ({
        ...estancia,
        jaula: { jaulaId: JAULA_ID, codigo: 'G-01', area: 'GENERAL' },
      })),
      items.length,
      filtros,
    );
  },
};

beforeAll(async () => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    PLATAFORMA_BASE_URL: 'http://localhost:9',
    PACIENTES_BASE_URL: 'http://localhost:9',
    PACIENTES_FRONT_URL: PACIENTES + '/',
  });
  delete process.env.PLATAFORMA_JWKS_URL;
  const { AppModule } = await import('../../src/app.module');
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({})
    .overrideProvider(CONSULTA_HOSPITALIZACION_REPOSITORY)
    .useValue(memoria)
    .overrideProvider(RELOJ_HORARIOS)
    .useValue(() => AHORA_TABLERO)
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

beforeEach(() => {
  estancias = [estanciaPrincipal];
  jaulas = Array.from({ length: 8 }, (_, indice) => ({
    jaulaId: randomUUID(),
    codigo: `J-0${indice + 1}`,
    area: indice < 4 ? 'GENERAL' : 'AISLAMIENTO',
    estado: 'ACTIVA',
    ocupante:
      indice < 3
        ? {
            ...ESTANCIA_TABLERO,
            hospitalizacionId: indice === 0 ? ESTANCIA_ID : randomUUID(),
          }
        : null,
  }));
});

function tablero(authorization = token()) {
  return api.get(RUTA_TABLERO).set('Authorization', authorization).set('X-Sede-Id', SEDE_1);
}

it('Ocupación: responde ocho jaulas por área y tres pacientes con mascota, noches, infección y alertas', async () => {
  const { body } = await tablero().expect(200);
  expect(body.areas.map(({ area }: { area: string }) => area)).toEqual(['GENERAL', 'AISLAMIENTO']);
  const jaulas = body.areas.flatMap(
    (area: { jaulas: JaulaDelTablero[] }) => area.jaulas,
  ) as JaulaDelTablero[];
  expect(jaulas).toHaveLength(8);
  expect(jaulas.filter(({ ocupante }) => ocupante)).toHaveLength(3);
  expect(jaulas[0].ocupante).toMatchObject({
    hospitalizacionId: ESTANCIA_ID,
    mascota: {
      mascotaId: ESTANCIA_TABLERO.mascotaId,
      nombre: ESTANCIA_TABLERO.mascotaNombre,
      especieNombre: ESTANCIA_TABLERO.especieNombre,
    },
    alertas: ESTANCIA_TABLERO.alertas,
    tutorNombre: ESTANCIA_TABLERO.tutorNombre,
    ingresoEn: '2026-11-29T23:50:00-05:00',
    noches: 1,
    infeccioso: true,
    requiereAlta: false,
    motivoRequiereAlta: null,
    veterinario: {
      veterinarioId: ESTANCIA_TABLERO.veterinarioId,
      nombre: ESTANCIA_TABLERO.veterinarioNombre,
    },
  });
});

it('Requiere alta: el tablero expone la marca de una mascota fallecida', async () => {
  jaulas[0].ocupante = {
    ...ESTANCIA_TABLERO,
    requiereAlta: true,
    motivoRequiereAlta: 'FALLECIMIENTO',
  };
  const { body } = await tablero().expect(200);
  expect(body.areas[0].jaulas[0].ocupante).toMatchObject({
    requiereAlta: true,
    motivoRequiereAlta: 'FALLECIMIENTO',
  });
});

it('Evolución: entrega la URL de M1 con mascota y hospitalización', async () => {
  const { body } = await tablero().expect(200);
  expect(body.areas[0].jaulas[0].ocupante.urlEvolucion).toBe(
    `${PACIENTES}/atenciones?mascotaId=${ESTANCIA_TABLERO.mascotaId}&hospitalizacionId=${ESTANCIA_ID}`,
  );
});

it('Detalle: devuelve copia clínica, versión y tramos con el offset y la tarifa decimal', async () => {
  const inicioSiguiente = AHORA_TABLERO;
  estancias = [
    {
      ...estanciaPrincipal,
      version: 2,
      tramos: [
        { ...TRAMO_TABLERO, hasta: inicioSiguiente },
        {
          ...TRAMO_TABLERO,
          tramoId: randomUUID(),
          jaulaCodigo: 'U-02',
          area: 'UCI',
          desde: inicioSiguiente,
        },
      ],
    },
  ];
  const { body } = await api.get(RUTA_DETALLE).set('Authorization', token()).expect(200);
  expect(body).toMatchObject({
    estado: 'ACTIVA',
    version: 2,
    noches: 1,
    tutor: { tutorId: ESTANCIA_TABLERO.tutorId },
  });
  expect(body.tramos).toMatchObject([
    { jaulaCodigo: 'G-01', hasta: '2026-11-30T00:10:00-05:00', tarifaNoche: '85000.00' },
    { jaulaCodigo: 'U-02', desde: '2026-11-30T00:10:00-05:00', hasta: null },
  ]);
});

it('Historial: noviembre incluye una estancia cerrada que empezó en octubre', async () => {
  estancias.unshift({
    ...estanciaPrincipal,
    hospitalizacionId: randomUUID(),
    estado: 'CERRADA',
    ingresoEn: new Date('2026-11-01T04:00:00Z'),
    altaEn: new Date('2026-11-03T04:30:00Z'),
    motivoAlta: 'MEJORIA',
  });
  const { body } = await api
    .get(RUTA_HISTORIAL)
    .set('Authorization', token({ roles: ['ADMIN_CLINICA'] }))
    .query({
      estado: 'CERRADA',
      desde: '2026-11-01',
      hasta: '2026-11-30',
      pagina: 1,
      tamanoPagina: 1,
    })
    .expect(200);
  expect(body).toMatchObject({
    items: [
      {
        estado: 'CERRADA',
        ingresoEn: '2026-10-31T23:00:00-05:00',
        altaEn: '2026-11-02T23:30:00-05:00',
        motivoAlta: 'MEJORIA',
        noches: 2,
        jaula: { codigo: 'G-01' },
      },
    ],
    pagina: 1,
    tamanoPagina: 1,
    total: 1,
  });
});

it('Historial incluye el alta igual al inicio local y excluye el ingreso igual al fin exclusivo', async () => {
  const altaAlInicio = {
    ...estanciaPrincipal,
    hospitalizacionId: randomUUID(),
    estado: 'CERRADA' as const,
    ingresoEn: new Date('2026-10-31T05:00:00Z'),
    altaEn: new Date('2026-11-01T05:00:00Z'),
    motivoAlta: 'MEJORIA',
  };
  const ingresoAlFin = {
    ...estanciaPrincipal,
    hospitalizacionId: randomUUID(),
    ingresoEn: new Date('2026-12-01T05:00:00Z'),
  };
  estancias = [altaAlInicio, ingresoAlFin];
  const { body } = await api
    .get(RUTA_HISTORIAL)
    .set('Authorization', token())
    .query({ desde: '2026-11-01', hasta: '2026-11-30' })
    .expect(200);

  expect(body.total).toBe(1);
  expect(body.items).toMatchObject([{ hospitalizacionId: altaAlInicio.hospitalizacionId }]);
});

it.each([
  ['VETERINARIO', 200, 200],
  ['ADMIN_CLINICA', 200, 200],
  ['RECEPCIONISTA', 200, 403],
  ['CAJERO', 403, 403],
  ['AUX_FARMACIA', 403, 403],
] as const)('Rol %s aplica a los tres endpoints', async (rol, hospitalizacion, historial) => {
  const credencial = token({ roles: [rol] });
  await tablero(credencial).expect(hospitalizacion);
  await api.get(RUTA_DETALLE).set('Authorization', credencial).expect(hospitalizacion);
  await api.get(RUTA_HISTORIAL).set('Authorization', credencial).expect(historial);
});

it.each([RUTA_TABLERO, RUTA_DETALLE, RUTA_HISTORIAL])('Exige autenticación en %s', async (ruta) => {
  const { body } = await api.get(ruta).expect(401);
  expect(body.codigoError).toBe('NO_AUTENTICADO');
});

it('Tablero exige sede válida y admite una sede sin jaulas', async () => {
  const ausente = await api.get(RUTA_TABLERO).set('Authorization', token()).expect(403);
  const ajena = await tablero(token({ sedes: [SEDE_2] })).expect(403);
  expect(ausente.body.codigoError).toBe('SEDE_NO_PERMITIDA');
  expect(ajena.body.codigoError).toBe('SEDE_NO_PERMITIDA');
  await api
    .get(RUTA_TABLERO)
    .set('Authorization', token())
    .set('X-Sede-Id', SEDE_2)
    .expect(200, { areas: [] });
});

it('Oculta con 404 el detalle inexistente, de otra clínica, de otra sede y sin sedes en el token', async () => {
  for (const [ruta, credencial] of [
    [RUTA_HISTORIAL + '/' + randomUUID(), token()],
    [RUTA_DETALLE, token({ clinicaId: randomUUID() })],
    [RUTA_DETALLE, token({ sedes: [SEDE_2] })],
    [RUTA_DETALLE, token({ sedes: [] })],
  ]) {
    const { body } = await api.get(ruta).set('Authorization', credencial).expect(404);
    expect(body).toMatchObject({
      codigoError: 'HOSPITALIZACION_NO_ENCONTRADA',
      mensaje: 'La hospitalización no existe en la clínica.',
    });
  }
  await api.get(RUTA_DETALLE).set('Authorization', token()).set('X-Sede-Id', SEDE_2).expect(200);
});

it('Valida el identificador mal formado como DATOS_INVALIDOS', async () => {
  const { body } = await api
    .get(RUTA_HISTORIAL + '/incorrecto')
    .set('Authorization', token())
    .expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: [{ campo: 'hospitalizacionId' }],
  });
});

it.each([
  { estado: 'ALTA' },
  { desde: '2026-02-30' },
  { desde: '2026-12-01', hasta: '2026-11-01' },
  { hasta: '30/11/2026' },
  { pagina: 0 },
  { tamanoPagina: 101 },
  { otro: true },
])('Valida la consulta de historial %j', async (consulta) => {
  const { body } = await api
    .get(RUTA_HISTORIAL)
    .set('Authorization', token())
    .query(consulta)
    .expect(400);
  expect(body.codigoError).toBe('DATOS_INVALIDOS');
});

it('Historial usa las sedes del token y acota por cabecera válida', async () => {
  estancias.push({ ...estanciaPrincipal, hospitalizacionId: randomUUID(), sedeId: SEDE_2 });
  const ambas = await api.get(RUTA_HISTORIAL).set('Authorization', token()).expect(200);
  expect(ambas.body.total).toBe(2);
  const una = await api
    .get(RUTA_HISTORIAL)
    .set('Authorization', token())
    .set('X-Sede-Id', SEDE_2)
    .expect(200);
  expect(una.body.items.map((fila: { sedeId: string }) => fila.sedeId)).toEqual([SEDE_2]);
  const ninguna = await api
    .get(RUTA_HISTORIAL)
    .set('Authorization', token({ sedes: [] }))
    .expect(200);
  expect(ninguna.body.total).toBe(0);
});

it.each([
  ['una sede de otro token', SEDE_AJENA],
  ['un valor mal formado', 'sede-invalida'],
])('Historial ignora X-Sede-Id con %s y mantiene el aislamiento', async (_caso, cabecera) => {
  const estanciaSegundaSede = {
    ...estanciaPrincipal,
    hospitalizacionId: randomUUID(),
    sedeId: SEDE_2,
  };
  estancias.push(
    estanciaSegundaSede,
    { ...estanciaPrincipal, hospitalizacionId: randomUUID(), sedeId: SEDE_AJENA },
    { ...estanciaPrincipal, hospitalizacionId: randomUUID(), clinicaId: CLINICA_AJENA },
  );

  const { body } = await api
    .get(RUTA_HISTORIAL)
    .set('Authorization', token())
    .set('X-Sede-Id', cabecera)
    .expect(200);

  expect(body.total).toBe(2);
  expect(body.items).toHaveLength(2);
  expect(body.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ hospitalizacionId: ESTANCIA_ID, sedeId: SEDE_1 }),
      expect.objectContaining({
        hospitalizacionId: estanciaSegundaSede.hospitalizacionId,
        sedeId: SEDE_2,
      }),
    ]),
  );
});

it('OpenAPI documenta roles, cabeceras, parámetros, ejemplos de respuesta y errores', async () => {
  const { body } = await api.get('/docs-json').expect(200);
  for (const [ruta, roles] of [
    [RUTA_TABLERO, ['VETERINARIO', 'RECEPCIONISTA', 'ADMIN_CLINICA']],
    [RUTA_HISTORIAL + '/{hospitalizacionId}', ['VETERINARIO', 'RECEPCIONISTA', 'ADMIN_CLINICA']],
    [RUTA_HISTORIAL, ['VETERINARIO', 'ADMIN_CLINICA']],
  ] as const) {
    const operacion = body.paths[ruta].get;
    for (const rol of roles) expect(operacion.description).toContain(rol);
    expect(operacion.security).toEqual([{ bearer: [] }]);
    expect(operacion.parameters).toContainEqual(
      expect.objectContaining({ name: 'X-Correlacion-Id', in: 'header', required: false }),
    );
    expect(operacion.responses['200'].content['application/json'].schema.example).toBeDefined();
    for (const estado of ['400', '401', '403', '422'])
      expect(operacion.responses[estado]).toBeDefined();
  }
  expect(body.paths[RUTA_TABLERO].get.parameters).toContainEqual(
    expect.objectContaining({ name: 'X-Sede-Id', required: true }),
  );
  expect(body.paths[RUTA_HISTORIAL].get.parameters).toContainEqual(
    expect.objectContaining({ name: 'X-Sede-Id', required: false }),
  );
  expect(body.paths[RUTA_HISTORIAL].get.parameters).toEqual(
    expect.arrayContaining(
      ['desde', 'hasta', 'estado', 'pagina', 'tamanoPagina'].map((name) =>
        expect.objectContaining({ name, in: 'query' }),
      ),
    ),
  );
  expect(body.paths[RUTA_HISTORIAL + '/{hospitalizacionId}'].get.responses['404'].description).toBe(
    'HOSPITALIZACION_NO_ENCONTRADA',
  );
});
