// Feature M1-005
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso «Registrar fallecimiento» con el acceso a datos Prisma de mascotas y el outbox
// reales. Comprueba lo que los dobles en memoria no pueden: el cambio de estado y la fila de
// `outbox_evento` en una sola transacción (rollback real si el outbox falla, NFR-001), un solo
// aviso aunque dos peticiones lleguen a la vez (SC-001), los CHECK de la migración
// (20261201000500), el aislamiento entre clínicas y la lectura de los datos de fallecimiento. Se
// omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { RegistrarFallecimientoService } from '../../../src/application/services/registro/registrar-fallecimiento.service';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { MascotaFallecidaError } from '../../../src/domain/errors/mascota-fallecida.error';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { fechaLocal } from '../../../src/domain/model/shared/fechas';
import type { OutboxPort } from '../../../src/domain/ports/out/outbox.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { MascotaEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/mascota-eventos.outbox';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const VETERINARIO_ID = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';

describeConBaseDeDatos('PostgreSQL: registrar fallecimiento (M1-005)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: RegistrarFallecimientoService;
  let mascotas: PrismaMascotaRepository;
  let contexto: ContextoPeticionService;
  let outboxFalla: { activo: boolean };

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: VETERINARIO_ID,
    clinicaId,
    nombre: 'Vera',
    roles: ['VETERINARIO'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });
  const ayer = () => fechaLocal(new Date(Date.now() - 86_400_000), 'America/Bogota');
  /** El adaptador del outbox lee clínica y zona del contexto de la petición. */
  const enPeticion = <T>(clinicaId: string, trabajo: () => Promise<T>): Promise<T> =>
    contexto.iniciar(
      {
        clinicaId,
        roles: ['VETERINARIO'],
        sedes: [],
        zonaHoraria: 'America/Bogota',
        correlacionId: randomUUID(),
      },
      trabajo,
    );
  const fallecer = (clinicaId: string, mascotaId: string, fecha: string, version = 1) =>
    enPeticion(clinicaId, () =>
      servicio.registrarFallecimiento(actorDe(clinicaId), mascotaId, {
        fecha,
        causa: 'Vejez',
        version,
      }),
    );
  /** Una clínica con un tutor y una mascota activa nacida el 2024-03-10. */
  const mascotaNueva = async (nacimiento: string | null = '2024-03-10') => {
    const clinicaId = randomUUID();
    const tutorId = randomUUID();
    const especieId = randomUUID();
    const mascotaId = randomUUID();
    await admin.tutor.create({
      data: {
        id: tutorId,
        clinicaId,
        tipoDocumento: 'CC',
        numeroDocumento: String(1_000_000_000 + Math.floor(Math.random() * 1e8)),
        nombres: 'Ana',
        apellidos: 'Pérez',
        creadoPor: VETERINARIO_ID,
        actualizadoPor: VETERINARIO_ID,
      },
    });
    await admin.especie.create({
      data: { id: especieId, clinicaId, codigo: 'CANINO', nombre: 'Canino' },
    });
    await admin.mascota.create({
      data: {
        id: mascotaId,
        clinicaId,
        tutorId,
        numeroHistoria: 'HC-000001',
        nombre: 'Luna',
        especieId,
        sexo: 'HEMBRA',
        esterilizado: false,
        tamano: 'MEDIANO',
        fechaNacimiento: nacimiento ? new Date(`${nacimiento}T00:00:00Z`) : null,
        creadoPor: VETERINARIO_ID,
        actualizadoPor: VETERINARIO_ID,
      },
    });
    return { clinicaId, tutorId, mascotaId };
  };
  const avisos = (mascotaId: string) =>
    admin.$queryRaw<Array<{ routing_key: string }>>(
      Prisma.sql`SELECT routing_key FROM outbox_evento WHERE tipo_evento = 'MASCOTA_INACTIVADA' AND sobre->'datos'->>'mascotaId' = ${mascotaId}`,
    );

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);

    contexto = new ContextoPeticionService();
    outboxFalla = { activo: false };
    const real = new OutboxRepository();
    const outbox: OutboxPort = {
      agregar: async (s, tx) => {
        await real.agregar(s, tx);
        if (outboxFalla.activo) throw new Error('la base se cayó al escribir en el outbox');
      },
      tomarPendientes: (l, tx) => real.tomarPendientes(l, tx),
      marcarPublicado: (i, tx) => real.marcarPublicado(i, tx),
      registrarFallo: (i, e, tx) => real.registrarFallo(i, e, tx),
    };
    mascotas = new PrismaMascotaRepository(app);
    servicio = new RegistrarFallecimientoService(
      new TransaccionPrisma(app),
      mascotas,
      new MascotaEventosOutbox(new FabricaSobres(contexto), outbox),
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  beforeEach(async () => {
    await admin.$executeRawUnsafe(
      'TRUNCATE mascota_tutor_historial, mascota, tutor, raza, especie CASCADE',
    );
    await admin.$executeRawUnsafe('DELETE FROM outbox_evento');
    outboxFalla.activo = false;
  });

  it('Registro: la mascota queda FALLECIDA con fecha, causa, quién y cuándo, y hay exactamente una fila MASCOTA_INACTIVADA en el outbox', async () => {
    const { clinicaId, mascotaId } = await mascotaNueva();
    const fecha = ayer();
    expect(await fallecer(clinicaId, mascotaId, fecha)).toEqual({
      mascotaId,
      estado: 'FALLECIDA',
      version: 2,
    });
    const fila = await admin.mascota.findUniqueOrThrow({ where: { id: mascotaId } });
    expect(fila).toMatchObject({
      estado: 'FALLECIDA',
      causaFallecimiento: 'Vejez',
      fallecimientoRegistradoPor: VETERINARIO_ID,
      actualizadoPor: VETERINARIO_ID,
      version: 2,
    });
    expect(fila.fechaFallecimiento!.toISOString().slice(0, 10)).toBe(fecha);
    expect(fila.fallecimientoRegistradoEn).toBeInstanceOf(Date);
    const filas = await avisos(mascotaId);
    expect(filas).toEqual([{ routing_key: 'pacientes.mascota.inactivada' }]);
    const leida = await mascotas.buscar(clinicaId, mascotaId);
    expect(leida!.fallecimiento).toMatchObject({
      fecha,
      causa: 'Vejez',
      registradoPor: VETERINARIO_ID,
    });
  });

  it('NFR-001 atomicidad: si el outbox falla, la mascota sigue ACTIVA (rollback real) y no queda ninguna fila', async () => {
    const { clinicaId, mascotaId } = await mascotaNueva();
    outboxFalla.activo = true;
    await expect(fallecer(clinicaId, mascotaId, ayer())).rejects.toThrow('outbox');
    const fila = await admin.mascota.findUniqueOrThrow({ where: { id: mascotaId } });
    expect(fila).toMatchObject({ estado: 'ACTIVA', version: 1, causaFallecimiento: null });
    expect(fila.fechaFallecimiento).toBeNull();
    expect(await avisos(mascotaId)).toEqual([]);
  });

  it('Doble registro y SC-001: el segundo se rechaza y dos peticiones simultáneas dejan un solo aviso', async () => {
    const { clinicaId, mascotaId } = await mascotaNueva();
    const resultados = await Promise.allSettled([
      fallecer(clinicaId, mascotaId, ayer()),
      fallecer(clinicaId, mascotaId, ayer()),
    ]);
    const rechazos = resultados.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(rechazos).toHaveLength(1);
    expect(
      [VersionEnConflictoError, MascotaFallecidaError].some((E) => rechazos[0].reason instanceof E),
    ).toBe(true);
    expect(await avisos(mascotaId)).toHaveLength(1);
    await expect(fallecer(clinicaId, mascotaId, ayer(), 2)).rejects.toBeInstanceOf(
      MascotaFallecidaError,
    );
    expect(await avisos(mascotaId)).toHaveLength(1);
  });

  it('aislamiento: una mascota de otra clínica no existe para quien pregunta y no cambia', async () => {
    const a = await mascotaNueva();
    const b = await mascotaNueva();
    await expect(fallecer(b.clinicaId, a.mascotaId, ayer())).rejects.toBeInstanceOf(
      MascotaNoEncontradaError,
    );
    expect((await admin.mascota.findUniqueOrThrow({ where: { id: a.mascotaId } })).estado).toBe(
      'ACTIVA',
    );
    expect(await avisos(a.mascotaId)).toEqual([]);
  });

  it('los CHECK de la migración: datos de fallecimiento solo si falleció, fecha no anterior al nacimiento, causa de hasta 500', async () => {
    const { mascotaId } = await mascotaNueva('2024-03-10');
    const cambiar = (data: Prisma.MascotaUpdateInput) =>
      admin.mascota.update({ where: { id: mascotaId }, data });
    // Datos de fallecimiento en una mascota ACTIVA (también el instante nuevo).
    await expect(cambiar({ fallecimientoRegistradoEn: new Date() })).rejects.toThrow();
    // Fecha anterior al nacimiento.
    await expect(
      cambiar({ estado: 'FALLECIDA', fechaFallecimiento: new Date('2023-12-31T00:00:00Z') }),
    ).rejects.toThrow();
    // Causa de más de 500 caracteres.
    await expect(
      cambiar({ estado: 'FALLECIDA', causaFallecimiento: 'a'.repeat(501) }),
    ).rejects.toThrow();
    // El caso válido sí entra.
    await cambiar({
      estado: 'FALLECIDA',
      fechaFallecimiento: new Date('2026-12-01T00:00:00Z'),
      causaFallecimiento: 'a'.repeat(500),
      fallecimientoRegistradoEn: new Date(),
    });
  });
});
