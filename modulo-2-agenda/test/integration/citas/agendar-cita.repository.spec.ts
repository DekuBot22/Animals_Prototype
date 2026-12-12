// Feature M2-005
// Feature M2-011
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AgendarCitaService } from '../../../src/application/services/citas/agendar-cita.service';
import { GestionarHorariosDeVeterinariosService } from '../../../src/application/services/horarios/gestionar-horarios-de-veterinarios.service';
import {
  HorarioOcupadoError,
  MascotaConCitaEnEseHorarioError,
} from '../../../src/domain/errors/citas.error';
import { citaProgramada, citaUrgente } from '../../../src/domain/model/citas/cita';
import { PACIENTES_PORT } from '../../../src/domain/ports/out/pacientes.port';
import type { ContextoPeticionPort } from '../../../src/domain/ports/out/contexto-peticion.port';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaHorariosRepository } from '../../../src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { configurarAplicacion } from '../../../src/infrastructure/config/aplicacion';
import { RELOJ_HORARIOS } from '../../../src/infrastructure/config/horarios.module';
import { barrera, esperarBloqueo, pidDe } from '../../support/bloqueos-postgres';
import { fechaCita, FECHA_CITA, OTRO_VETERINARIO } from '../../support/citas';
import { DATOS_M0, FRANJA, VET_M0 } from '../../support/horarios';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import {
  FICHA_PACIENTE,
  MASCOTA_ID,
  OTRA_MASCOTA_ID,
  SERVICIO_AGENDA,
  SERVICIO_ID,
} from '../../support/pacientes';
import {
  claimsBase,
  firmarToken,
  generarParRsa,
  SEDE_1,
  SEDE_2,
  USUARIO_1,
} from '../../support/tokens';

describeConBaseDeDatos('Persistencia de M2-005 en PostgreSQL', () => {
  let prisma: PrismaService;
  let citas: PrismaCitaRepository;
  let horarios: PrismaHorariosRepository;
  let transaccion: TransaccionPrisma;
  let a: string;
  let b: string;
  let app: NestExpressApplication | undefined;
  const zonaHoraria = 'America/Bogota';
  const servicio = { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID, agendable: true };
  const inicio = fechaCita('10:00');
  const fin = fechaCita('10:30');
  const ahora = fechaCita('09:00');

  beforeAll(async () => {
    const anterior = process.env.VERIFICAR_FILTRO_CLINICA;
    try {
      process.env.VERIFICAR_FILTRO_CLINICA = 'true';
      prisma = new PrismaService({
        databaseUrl: TEST_DATABASE_URL,
        clientes: [],
        puerto: 3002,
        corsOrigenes: [],
        rabbitmqUrl: '',
      });
    } finally {
      if (anterior === undefined) delete process.env.VERIFICAR_FILTRO_CLINICA;
      else process.env.VERIFICAR_FILTRO_CLINICA = anterior;
    }
    await prisma.$connect();
    citas = new PrismaCitaRepository(prisma);
    horarios = new PrismaHorariosRepository(prisma);
    transaccion = new TransaccionPrisma(prisma);
  });

  beforeEach(() => {
    a = randomUUID();
    b = randomUUID();
  });

  afterEach(async () => {
    if (!prisma) return;
    for (const clinicaId of [a, b]) {
      await prisma.cita.deleteMany({ where: { clinicaId } });
      await prisma.bloqueoAgenda.deleteMany({ where: { clinicaId } });
      await prisma.horarioFranja.deleteMany({ where: { clinicaId } });
      await prisma.veterinarioAgenda.deleteMany({ where: { clinicaId } });
    }
  });

  afterAll(async () => {
    await app?.close();
    if (!app) await prisma?.$disconnect();
  });

  it('X-Sede-Id y clínica se aplican a las tres rutas con persistencia real', async () => {
    const par = generarParRsa();
    const entorno = { ...process.env };
    try {
      Object.assign(process.env, {
        DATABASE_URL: TEST_DATABASE_URL,
        RABBITMQ_URL: '',
        PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
        PLATAFORMA_BASE_URL: 'http://localhost:9',
        PACIENTES_BASE_URL: 'http://localhost:9',
      });
      delete process.env.PLATAFORMA_JWKS_URL;
      const { AppModule } = await import('../../../src/app.module');
      const modulo = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue(prisma)
        .overrideProvider(PACIENTES_PORT)
        .useValue({
          obtenerFicha: async () => FICHA_PACIENTE,
          obtenerServicio: async () => servicio,
        })
        .overrideProvider(RELOJ_HORARIOS)
        .useValue(() => ahora)
        .compile();
      app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
      configurarAplicacion(app, []);
      await app.listen(0, '127.0.0.1');
    } finally {
      process.env = entorno;
    }

    await horarios.reemplazarFranjas(a, VET_M0, [FRANJA], 0, ahora);
    const api = request(app.getHttpServer());
    const autorizacion = (clinicaId: string) =>
      `Bearer ${firmarToken(par, claimsBase({ clinicaId, sedes: [SEDE_1, SEDE_2] }))}`;
    const programada = {
      mascotaId: MASCOTA_ID,
      servicioId: SERVICIO_ID,
      veterinarioId: VET_M0.veterinarioId,
      inicio: '2026-12-21T10:00:00-05:00',
    };
    const solicitudes = [
      () => api.get('/api/disponibilidad').query({ fecha: FECHA_CITA, servicioId: SERVICIO_ID }),
      () => api.post('/api/citas').send(programada),
      () => api.post('/api/citas/urgencias').send({ mascotaId: MASCOTA_ID, motivo: 'Urgencia' }),
    ];
    for (const enviar of solicitudes) {
      await enviar().set('Authorization', autorizacion(a)).expect(403);
      await enviar().set('Authorization', autorizacion(a)).set('X-Sede-Id', b).expect(403);
    }
    const [libres, agendar, urgencia] = solicitudes;
    await libres()
      .set('Authorization', autorizacion(b))
      .set('X-Sede-Id', SEDE_1)
      .expect(200, { duracionMin: 30, espacios: [] });
    const agenda = await libres()
      .set('Authorization', autorizacion(a))
      .set('X-Sede-Id', SEDE_1)
      .expect(200);
    expect(agenda.body.espacios).toContainEqual(
      expect.objectContaining({ inicio: programada.inicio }),
    );
    await agendar().set('Authorization', autorizacion(a)).set('X-Sede-Id', SEDE_2).expect(404);
    await agendar().set('Authorization', autorizacion(a)).set('X-Sede-Id', SEDE_1).expect(201);
    await urgencia().set('Authorization', autorizacion(a)).set('X-Sede-Id', SEDE_2).expect(201);
    expect(
      await prisma.cita.findMany({
        where: { clinicaId: a },
        select: { sedeId: true, tipo: true },
        orderBy: { tipo: 'asc' },
      }),
    ).toEqual([
      { sedeId: SEDE_1, tipo: 'PROGRAMADA' },
      { sedeId: SEDE_2, tipo: 'URGENCIA' },
    ]);
    expect(await prisma.cita.count({ where: { clinicaId: b } })).toBe(0);
  }, 30_000);

  function contexto(clinicaId: string, sedeId = SEDE_1): ContextoPeticionPort {
    return {
      clinicaId: () => clinicaId,
      obtener: () => ({
        clinicaId,
        sedeActiva: sedeId,
        zonaHoraria,
        correlacionId: 'prueba',
        roles: ['ADMIN_CLINICA'],
        usuarioId: USUARIO_1,
        sedes: [SEDE_1, SEDE_2],
      }),
      obtenerOpcional: () => undefined,
    };
  }

  function datos(clinicaId: string, mascotaId = MASCOTA_ID, sedeId = SEDE_1, agendadaEn = ahora) {
    return {
      clinicaId,
      sedeId,
      usuarioId: USUARIO_1,
      zonaHoraria,
      agendadaEn,
      ficha: { ...FICHA_PACIENTE, mascota: { ...FICHA_PACIENTE.mascota, mascotaId } },
    };
  }

  const insertar = (cita: Parameters<PrismaCitaRepository['insertar']>[0]) =>
    transaccion.ejecutar((tx) => citas.insertar(cita, tx));

  it.each([
    ['Doble reserva del veterinario entre sedes', VET_M0, OTRA_MASCOTA_ID, 'HORARIO_OCUPADO'],
    [
      'Mascota ocupada con veterinarios de sedes distintas',
      OTRO_VETERINARIO,
      MASCOTA_ID,
      'MASCOTA_CON_CITA_EN_ESE_HORARIO',
    ],
  ] as const)(
    '%s: dos inserciones simultáneas dejan una sola cita',
    async (_, veterinario, mascotaId, codigo) => {
      const repeticiones = codigo === 'MASCOTA_CON_CITA_EN_ESE_HORARIO' ? 20 : 1;
      for (let vuelta = 0; vuelta < repeticiones; vuelta += 1) {
        const resultados = await Promise.allSettled([
          insertar(citaProgramada(datos(a), inicio, VET_M0, servicio)),
          insertar(citaProgramada(datos(a, mascotaId, SEDE_2), inicio, veterinario, servicio)),
        ]);
        expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        expect(resultados.find((r) => r.status === 'rejected')).toMatchObject({
          reason: { codigo },
        });
        expect(await prisma.cita.count({ where: { clinicaId: a } })).toBe(1);
        await prisma.cita.deleteMany({ where: { clinicaId: a } });
      }
    },
    30_000,
  );

  it('Agendar concurrente espera en advisory antes de que PostgreSQL rechace el espacio para la mascota', async () => {
    const primeraInsertada = barrera<number>();
    const confirmar = barrera();
    const segundaIniciada = barrera<number>();
    const primera = transaccion.ejecutar(async (tx) => {
      const id = await citas.insertar(citaProgramada(datos(a), inicio, VET_M0, servicio), tx);
      primeraInsertada.liberar(await pidDe(tx));
      await confirmar.continuar;
      return id;
    });
    const segunda = primeraInsertada.continuar.then(() =>
      transaccion.ejecutar(async (tx) => {
        segundaIniciada.liberar(await pidDe(tx));
        return citas.insertar(
          citaProgramada(datos(a, MASCOTA_ID, SEDE_2), inicio, OTRO_VETERINARIO, servicio),
          tx,
        );
      }),
    );
    const resultados = Promise.allSettled([primera, segunda]);

    try {
      const pidPrimera = await primeraInsertada.continuar;
      const pidSegunda = await segundaIniciada.continuar;
      expect(await esperarBloqueo(prisma, pidSegunda, pidPrimera)).toBe('advisory');
    } finally {
      confirmar.liberar();
      await resultados;
    }

    expect(await resultados).toEqual([
      { status: 'fulfilled', value: expect.any(String) },
      {
        status: 'rejected',
        reason: expect.objectContaining({ codigo: 'MASCOTA_CON_CITA_EN_ESE_HORARIO' }),
      },
    ]);
  }, 15_000);

  it.each([
    ['El mismo espacio y veterinario', VET_M0, OTRA_MASCOTA_ID, HorarioOcupadoError],
    [
      'La misma mascota con dos veterinarios',
      OTRO_VETERINARIO,
      MASCOTA_ID,
      MascotaConCitaEnEseHorarioError,
    ],
  ] as const)(
    '%s en dos llamadas concurrentes a AgendarCitaService genera una sola cita',
    async (_, veterinario, mascotaId, errorEsperado) => {
      await horarios.reemplazarFranjas(a, VET_M0, [FRANJA], 0, ahora);
      await horarios.reemplazarFranjas(a, OTRO_VETERINARIO, [FRANJA], 0, ahora);
      const pacientes = {
        obtenerServicio: async () => servicio,
        obtenerFicha: async (id: string) => datos(a, id).ficha,
      };
      const accesoCitas = new PrismaCitaRepository(prisma);
      const insertarEnPrisma = accesoCitas.insertar.bind(accesoCitas);
      let liberar: () => void = () => {};
      const ambasListas = new Promise<void>((resolve) => {
        liberar = resolve;
      });
      let primeraEscritura: Promise<string> | undefined;
      // Ambas transacciones validan el espacio antes de escribir. La primera inserción
      // llega a PostgreSQL antes de enviar la segunda para que el rechazo sea por exclusión.
      const inserciones = jest
        .spyOn(accesoCitas, 'insertar')
        .mockImplementation(async (...args) => {
          if (!primeraEscritura) {
            primeraEscritura = ambasListas.then(() => insertarEnPrisma(...args));
            return primeraEscritura;
          }
          liberar();
          await primeraEscritura;
          return insertarEnPrisma(...args);
        });
      const agenda = new AgendarCitaService(
        contexto(a),
        pacientes,
        horarios,
        accesoCitas,
        transaccion,
        () => ahora,
      );
      const solicitud = {
        mascotaId: MASCOTA_ID,
        servicioId: SERVICIO_ID,
        veterinarioId: VET_M0.veterinarioId,
        inicio: '2026-12-21T10:00:00-05:00',
      };
      const resultados = await Promise.allSettled([
        agenda.agendar(solicitud).finally(liberar),
        agenda
          .agendar({ ...solicitud, mascotaId, veterinarioId: veterinario.veterinarioId })
          .finally(liberar),
      ]);
      expect(inserciones).toHaveBeenCalledTimes(2);
      expect(resultados).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ status: 'fulfilled' }),
          { status: 'rejected', reason: expect.any(errorEsperado) },
        ]),
      );
      expect(await prisma.cita.count({ where: { clinicaId: a } })).toBe(1);
    },
    30_000,
  );

  it('Aislamiento de lecturas y exclusiones por clínica y ámbito de la disponibilidad por sede', async () => {
    const aId = await insertar(citaProgramada(datos(a), inicio, VET_M0, servicio));
    const veterinarios = [VET_M0.veterinarioId];
    expect(await citas.listarProgramadas(b, veterinarios, { inicio, fin })).toEqual([]);
    expect(
      await citas.listar({
        clinicaId: b,
        veterinarioId: VET_M0.veterinarioId,
        desde: inicio,
        hasta: fin,
      }),
    ).toEqual([]);
    const bId = await insertar(
      citaProgramada(datos(b, MASCOTA_ID, SEDE_2), inicio, VET_M0, servicio),
    );
    expect(await citas.listarProgramadas(a, veterinarios, { inicio, fin })).toMatchObject([
      { citaId: aId, sedeId: SEDE_1 },
    ]);
    expect(
      await citas.listar({ clinicaId: b, veterinarioId: VET_M0.veterinarioId, desde: inicio }),
    ).toMatchObject([{ citaId: bId, sedeId: SEDE_2 }]);
    await horarios.reemplazarFranjas(a, VET_M0, [FRANJA], 0, ahora);
    const paciente = {
      obtenerServicio: async () => servicio,
      obtenerFicha: async () => FICHA_PACIENTE,
    };
    const enSede1 = new AgendarCitaService(
      contexto(a),
      paciente,
      horarios,
      citas,
      transaccion,
      () => ahora,
    );
    const enSede2 = new AgendarCitaService(
      contexto(a, SEDE_2),
      paciente,
      horarios,
      citas,
      transaccion,
      () => ahora,
    );
    const filtro = { fecha: FECHA_CITA, servicioId: SERVICIO_ID };
    expect((await enSede1.disponibilidad(filtro)).espacios).not.toHaveLength(0);
    expect((await enSede2.disponibilidad(filtro)).espacios).toEqual([]);
  });

  it('Rangos semiabiertos: permite citas consecutivas y cruces con estados inactivos', async () => {
    const anterior = await insertar(citaProgramada(datos(a), inicio, VET_M0, servicio));
    await insertar(citaProgramada(datos(a), fin, VET_M0, servicio));
    await prisma.cita.updateMany({
      where: { clinicaId: a, id: anterior },
      data: { estado: 'CANCELADA' },
    });
    await insertar(citaProgramada(datos(a), inicio, VET_M0, servicio));
    expect(await prisma.cita.count({ where: { clinicaId: a } })).toBe(3);
  });

  it('Urgencia 10:05: impide bloquear 10:00–12:00 pero permite disponibilidad y cita programada a las 10:00', async () => {
    const llegada = fechaCita('10:05');
    const id = await insertar(
      citaUrgente({ ...datos(a, MASCOTA_ID, SEDE_1, llegada), motivo: 'Urgencia' }, VET_M0),
    );
    await horarios.reemplazarFranjas(a, VET_M0, [FRANJA], 0, ahora);
    expect(
      await citas.listar({
        clinicaId: a,
        veterinarioId: VET_M0.veterinarioId,
        desde: inicio,
        hasta: llegada,
      }),
    ).toEqual([]);
    const admin = new GestionarHorariosDeVeterinariosService(
      contexto(a),
      horarios,
      {
        veterinariosActivos: async () => [VET_M0],
        sedes: async () => DATOS_M0.sedes,
        clinica: async () => DATOS_M0.clinica,
      },
      citas,
      () => ahora,
    );
    await expect(
      admin.registrarBloqueo({
        veterinarioId: VET_M0.veterinarioId,
        inicio,
        fin: fechaCita('12:00'),
        motivo: 'PERMISO',
      }),
    ).rejects.toMatchObject({
      codigo: 'CITAS_EN_BLOQUEO',
      extras: {
        citas: [{ citaId: id, inicio: '2026-12-21T10:05:00-05:00', mascotaNombre: 'Luna' }],
      },
    });
    const agenda = new AgendarCitaService(
      contexto(a),
      { obtenerFicha: async () => FICHA_PACIENTE, obtenerServicio: async () => servicio },
      horarios,
      citas,
      transaccion,
      () => ahora,
    );
    const { espacios } = await agenda.disponibilidad({
      fecha: FECHA_CITA,
      servicioId: SERVICIO_ID,
    });
    expect(espacios).toContainEqual(
      expect.objectContaining({ inicio: '2026-12-21T10:00:00-05:00' }),
    );
    const [programada, otraUrgencia] = await Promise.all([
      agenda.agendar({
        mascotaId: MASCOTA_ID,
        servicioId: SERVICIO_ID,
        veterinarioId: VET_M0.veterinarioId,
        inicio: '2026-12-21T10:00:00-05:00',
      }),
      insertar(
        citaUrgente(
          { ...datos(a, MASCOTA_ID, SEDE_1, llegada), motivo: 'Urgencia concurrente' },
          VET_M0,
        ),
      ),
    ]);
    expect(otraUrgencia).not.toBe(id);
    const guardada = await prisma.cita.findUnique({
      where: { clinicaId_id: { clinicaId: a, id: programada.citaId } },
    });
    expect(guardada).toMatchObject({
      clinicaId: a,
      estado: 'PROGRAMADA',
      inicio,
      fin,
      zonaHoraria,
      agendadaEn: ahora,
      mascotaId: MASCOTA_ID,
      mascotaNombre: 'Luna',
      especieNombre: 'Canino',
      alertas: FICHA_PACIENTE.mascota.alertas,
      tutorId: FICHA_PACIENTE.tutor.tutorId,
      tutorNombre: FICHA_PACIENTE.tutor.nombre,
      tutorEmail: FICHA_PACIENTE.tutor.email,
      tutorTelefono: FICHA_PACIENTE.tutor.telefono,
      aceptaRecordatorios: true,
      contactoActualizadoEn: null,
      servicioId: SERVICIO_ID,
      servicioCodigo: servicio.codigo,
      servicioNombre: servicio.nombre,
      duracionMin: 30,
      veterinarioNombre: VET_M0.nombre,
      creadoPor: USUARIO_1,
      actualizadoPor: USUARIO_1,
      version: 1,
    });
    expect(
      await prisma.cita.findUnique({ where: { clinicaId_id: { clinicaId: a, id } } }),
    ).toMatchObject({
      tipo: 'URGENCIA',
      estado: 'EN_SALA',
      inicio: llegada,
      fin: llegada,
      llegadaEn: llegada,
      servicioId: null,
      duracionMin: null,
    });
  });
});
