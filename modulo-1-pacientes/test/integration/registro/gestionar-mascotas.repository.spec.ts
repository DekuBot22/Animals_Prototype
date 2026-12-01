// Feature M1-004
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de mascotas con su acceso a datos Prisma, el contador `contador_consecutivo` con
// `FOR UPDATE` y el outbox reales. Comprueba lo que los dobles en memoria no pueden: números de
// historia sin huecos ni repetidos con registros simultáneos y tras un rollback (NFR-001, SC-001), el
// índice único (clinica_id, microchip) también en una carrera, los CHECK de la migración, las llaves
// foráneas sin borrado en cascada, el aislamiento entre clínicas, la atomicidad del cambio de tutor
// con su historial y su `TUTOR_ACTUALIZADO` en `outbox_evento` (rollback real) y el control de
// versión en una carrera. Se omite sin TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GestionarMascotasService } from '../../../src/application/services/registro/gestionar-mascotas.service';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { MicrochipDuplicadoError } from '../../../src/domain/errors/microchip-duplicado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { OutboxPort } from '../../../src/domain/ports/out/outbox.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { TutorEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/tutor-eventos.outbox';
import { PrismaEspecieRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-especie.repository';
import { PrismaRazaRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-raza.repository';
import { ConsecutivoService } from '../../../src/infrastructure/adapters/out/persistence/consecutivo.service';
import { PrismaMascotaTutorHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota-tutor-historial.repository';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { PrismaTutorRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-tutor.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const RECEPCIONISTA_ID = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: mascotas (M1-004)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: GestionarMascotasService;
  let mascotas: PrismaMascotaRepository;
  let contexto: ContextoPeticionService;
  let outboxFalla: { activo: boolean };

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: RECEPCIONISTA_ID,
    clinicaId,
    nombre: 'Ana',
    roles: ['RECEPCIONISTA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });
  /** El adaptador del outbox lee clínica y zona del contexto de la petición. */
  const enPeticion = <T>(clinicaId: string, trabajo: () => Promise<T>): Promise<T> =>
    contexto.iniciar(
      {
        clinicaId,
        roles: ['RECEPCIONISTA'],
        sedes: [],
        zonaHoraria: 'America/Bogota',
        correlacionId: randomUUID(),
      },
      trabajo,
    );
  let documento = 1_000_000_000;
  const sembrarTutor = async (clinicaId: string): Promise<string> => {
    const id = randomUUID();
    await admin.tutor.create({
      data: {
        id,
        clinicaId,
        tipoDocumento: 'CC',
        numeroDocumento: String(++documento),
        nombres: 'Ana',
        apellidos: 'Pérez',
        email: 'ana@example.com',
        telefono: '3001234567',
        creadoPor: RECEPCIONISTA_ID,
        actualizadoPor: RECEPCIONISTA_ID,
      },
    });
    return id;
  };
  const sembrarEspecie = async (clinicaId: string, codigo = 'CANINO') => {
    const id = randomUUID();
    await admin.especie.create({ data: { id, clinicaId, codigo, nombre: codigo } });
    return id;
  };
  const sembrarRaza = async (clinicaId: string, especieId: string, nombre: string) => {
    const id = randomUUID();
    await admin.raza.create({ data: { id, clinicaId, especieId, nombre } });
    return id;
  };
  const luna = (tutorId: string, especieId: string, cambios: Record<string, unknown> = {}) => ({
    tutorId,
    nombre: 'Luna',
    especieId,
    sexo: 'HEMBRA',
    esterilizado: false,
    tamano: 'MEDIANO',
    pesoKg: '12',
    ...cambios,
  });
  const registrar = (clinicaId: string, comando: ReturnType<typeof luna>) =>
    enPeticion(clinicaId, () => servicio.registrar(actorDe(clinicaId), comando));
  const ultimoValor = async (clinicaId: string) =>
    (
      await admin.contadorConsecutivo.findUnique({
        where: { clinicaId_tipo: { clinicaId, tipo: 'HISTORIA' } },
      })
    )?.ultimoValor ?? 0;
  /** Entorno de una clínica con dos tutores, la especie Canino y la raza Labrador. */
  const clinicaNueva = async () => {
    const clinicaId = randomUUID();
    return {
      clinicaId,
      ana: await sembrarTutor(clinicaId),
      carlos: await sembrarTutor(clinicaId),
      canino: await sembrarEspecie(clinicaId),
    };
  };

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
    servicio = new GestionarMascotasService(
      new TransaccionPrisma(app),
      mascotas,
      new PrismaMascotaTutorHistorialRepository(app),
      new PrismaTutorRepository(app),
      new PrismaEspecieRepository(app),
      new PrismaRazaRepository(app),
      new ConsecutivoService(),
      new TutorEventosOutbox(new FabricaSobres(contexto), outbox),
      new GeneradorIdCrypto(),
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
    await admin.$executeRawUnsafe('DELETE FROM contador_consecutivo');
    outboxFalla.activo = false;
  });

  it('Registro: queda ACTIVA con HC-000001, con peso, fecha y auditoría; el contador queda en 1; no hay evento', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const raza = await sembrarRaza(clinicaId, canino, 'Labrador');
    const { mascotaId, numeroHistoria } = await registrar(
      clinicaId,
      luna(ana, canino, {
        razaId: raza,
        fechaNacimiento: '2023-05-14',
        microchip: '985112003456789',
        pesoKg: '12.5',
        alergias: 'Penicilina',
      }),
    );
    expect(numeroHistoria).toBe('HC-000001');
    const fila = await admin.mascota.findUniqueOrThrow({ where: { id: mascotaId } });
    expect(fila).toMatchObject({
      clinicaId,
      tutorId: ana,
      numeroHistoria: 'HC-000001',
      estado: 'ACTIVA',
      razaId: raza,
      microchip: '985112003456789',
      alergias: 'Penicilina',
      version: 1,
      creadoPor: RECEPCIONISTA_ID,
      actualizadoPor: RECEPCIONISTA_ID,
    });
    expect(fila.pesoKg?.toFixed(2)).toBe('12.50');
    expect(fila.fechaNacimiento?.toISOString().slice(0, 10)).toBe('2023-05-14');
    expect(await ultimoValor(clinicaId)).toBe(1);
    expect(await admin.outboxEvento.count()).toBe(0);
  });

  it('NFR-001 / SC-001: 20 registros simultáneos reciben 20 números distintos y seguidos (FOR UPDATE real)', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const resultados = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        registrar(clinicaId, luna(ana, canino, { nombre: `Mascota ${i}` })),
      ),
    );
    const numeros = resultados.map((r) => Number(r.numeroHistoria.slice(3))).sort((a, b) => a - b);
    expect(numeros).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(await ultimoValor(clinicaId)).toBe(20);
    expect(await admin.mascota.count({ where: { clinicaId } })).toBe(20);
  });

  it('cada clínica lleva su propio contador', async () => {
    const a = await clinicaNueva();
    const b = await clinicaNueva();
    await registrar(a.clinicaId, luna(a.ana, a.canino));
    await registrar(a.clinicaId, luna(a.ana, a.canino));
    const deB = await registrar(b.clinicaId, luna(b.ana, b.canino));
    expect(deB.numeroHistoria).toBe('HC-000001');
    expect(await ultimoValor(a.clinicaId)).toBe(2);
  });

  it('SC-001: un registro que la base rechaza (microchip repetido) revierte el contador: el siguiente no deja hueco', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    await registrar(clinicaId, luna(ana, canino, { microchip: '985112003456789' }));
    await expect(
      registrar(clinicaId, luna(ana, canino, { microchip: '985112003456789' })),
    ).rejects.toThrow(MicrochipDuplicadoError);
    expect(await ultimoValor(clinicaId)).toBe(1);
    const siguiente = await registrar(clinicaId, luna(ana, canino));
    expect(siguiente.numeroHistoria).toBe('HC-000002');
  });

  it('Microchip repetido en una carrera: el índice único deja pasar a una sola y el contador no se gasta de más', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const resultados = await Promise.allSettled(
      [1, 2, 3, 4].map(() =>
        registrar(clinicaId, luna(ana, canino, { microchip: '985112003456789' })),
      ),
    );
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      resultados.filter(
        (r) => r.status === 'rejected' && r.reason instanceof MicrochipDuplicadoError,
      ),
    ).toHaveLength(3);
    expect(await ultimoValor(clinicaId)).toBe(1);
  });

  it('el microchip es único por clínica: otra clínica puede repetirlo; varias mascotas sin microchip conviven', async () => {
    const a = await clinicaNueva();
    const b = await clinicaNueva();
    await registrar(a.clinicaId, luna(a.ana, a.canino, { microchip: '985112003456789' }));
    await registrar(b.clinicaId, luna(b.ana, b.canino, { microchip: '985112003456789' }));
    await registrar(a.clinicaId, luna(a.ana, a.canino));
    await registrar(a.clinicaId, luna(a.ana, a.canino));
    expect(await admin.mascota.count({ where: { clinicaId: a.clinicaId } })).toBe(3);
  });

  it('el número de historia nunca se reutiliza, ni siquiera si la mascota fallece', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const primera = await registrar(clinicaId, luna(ana, canino));
    await admin.mascota.update({
      where: { id: primera.mascotaId },
      data: {
        estado: 'FALLECIDA',
        fechaFallecimiento: new Date('2026-12-01T00:00:00Z'),
        causaFallecimiento: 'Vejez',
        fallecimientoRegistradoPor: RECEPCIONISTA_ID,
      },
    });
    const segunda = await registrar(clinicaId, luna(ana, canino));
    expect(segunda.numeroHistoria).toBe('HC-000002');
  });

  it('los CHECK de la migración rechazan lo que el dominio ya rechaza (la base es la última defensa)', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    let n = 0;
    const insertar = (cambios: Record<string, unknown> = {}) => {
      const datos = {
        id: randomUUID(),
        clinicaId,
        tutorId: ana,
        numeroHistoria: `HC-9${String(++n).padStart(5, '0')}`,
        nombre: 'X',
        especieId: canino,
        sexo: 'HEMBRA',
        esterilizado: false,
        tamano: 'MEDIANO',
        creadoPor: RECEPCIONISTA_ID,
        actualizadoPor: RECEPCIONISTA_ID,
        ...cambios,
      };
      return admin.mascota.create({ data: datos as Prisma.MascotaUncheckedCreateInput });
    };
    await expect(insertar({ microchip: '98511200345678' })).rejects.toThrow();
    await expect(insertar({ microchip: '98511200345678A' })).rejects.toThrow();
    await expect(insertar({ pesoKg: '0' })).rejects.toThrow();
    await expect(insertar({ pesoKg: '0.00' })).rejects.toThrow();
    await expect(insertar({ sexo: 'X' })).rejects.toThrow();
    await expect(insertar({ tamano: 'ENORME' })).rejects.toThrow();
    await expect(insertar({ estado: 'DESAPARECIDA' })).rejects.toThrow();
    await expect(insertar({ nombre: '' })).rejects.toThrow();
    // Datos de fallecimiento en una mascota ACTIVA.
    await expect(insertar({ causaFallecimiento: 'Vejez' })).rejects.toThrow();
    await expect(insertar({ pesoKg: '0.01', microchip: '985112003456789' })).resolves.toBeDefined();
    await expect(insertar({ pesoKg: '999.99' })).resolves.toBeDefined();
  });

  it('el número de historia y el microchip son únicos por clínica en la base (índices únicos con clinica_id)', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const base = {
      clinicaId,
      tutorId: ana,
      nombre: 'X',
      especieId: canino,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      creadoPor: RECEPCIONISTA_ID,
      actualizadoPor: RECEPCIONISTA_ID,
    };
    await admin.mascota.create({
      data: { ...base, id: randomUUID(), numeroHistoria: 'HC-000001' },
    });
    await expect(
      admin.mascota.create({ data: { ...base, id: randomUUID(), numeroHistoria: 'HC-000001' } }),
    ).rejects.toThrow();
  });

  it('sin borrado en cascada: un tutor, una especie o una raza con mascotas no se pueden borrar de la base', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const raza = await sembrarRaza(clinicaId, canino, 'Labrador');
    await registrar(clinicaId, luna(ana, canino, { razaId: raza }));
    await expect(admin.tutor.delete({ where: { id: ana } })).rejects.toThrow();
    await expect(admin.especie.delete({ where: { id: canino } })).rejects.toThrow();
    await expect(admin.raza.delete({ where: { id: raza } })).rejects.toThrow();
  });

  it('Raza de otra especie y raza o tutor de otra clínica: el caso de uso los rechaza antes de tocar la base', async () => {
    const a = await clinicaNueva();
    const b = await clinicaNueva();
    const felino = await sembrarEspecie(a.clinicaId, 'FELINO');
    const persa = await sembrarRaza(a.clinicaId, felino, 'Persa');
    await expect(
      registrar(a.clinicaId, luna(a.ana, a.canino, { razaId: persa })),
    ).rejects.toMatchObject({
      codigo: 'RAZA_NO_CORRESPONDE',
    });
    await expect(registrar(a.clinicaId, luna(b.ana, a.canino))).rejects.toMatchObject({
      codigo: 'TUTOR_NO_ENCONTRADO',
    });
    await expect(registrar(a.clinicaId, luna(a.ana, b.canino))).rejects.toMatchObject({
      codigo: 'ESPECIE_NO_ENCONTRADA',
    });
    expect(await ultimoValor(a.clinicaId)).toBe(0);
  });

  it('Aislamiento: buscar, listar y contar solo ven las mascotas de la propia clínica', async () => {
    const a = await clinicaNueva();
    const b = await clinicaNueva();
    const deA = await registrar(a.clinicaId, luna(a.ana, a.canino));
    await registrar(b.clinicaId, luna(b.ana, b.canino));
    expect(await mascotas.buscar(a.clinicaId, deA.mascotaId)).not.toBeNull();
    expect(await mascotas.buscar(b.clinicaId, deA.mascotaId)).toBeNull();
    expect(await mascotas.listarPorTutor(b.clinicaId, a.ana)).toEqual([]);
    expect([...(await mascotas.contarActivasPorTutor(b.clinicaId, [a.ana]))]).toEqual([[a.ana, 0]]);
    expect([...(await mascotas.contarActivasPorTutor(a.clinicaId, [a.ana, a.carlos]))]).toEqual([
      [a.ana, 1],
      [a.carlos, 0],
    ]);
  });

  it('T017: mascotasActivas cuenta solo las ACTIVA del tutor', async () => {
    const { clinicaId, ana, carlos, canino } = await clinicaNueva();
    await registrar(clinicaId, luna(ana, canino));
    const fallece = await registrar(clinicaId, luna(ana, canino));
    await registrar(clinicaId, luna(carlos, canino));
    await admin.mascota.update({ where: { id: fallece.mascotaId }, data: { estado: 'FALLECIDA' } });
    const cuentas = await mascotas.contarActivasPorTutor(clinicaId, [ana, carlos]);
    expect(cuentas.get(ana)).toBe(1);
    expect(cuentas.get(carlos)).toBe(1);
  });

  it('Edición concurrente: dos ediciones con la misma versión, una gana y la otra recibe VERSION_EN_CONFLICTO', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const { mascotaId } = await registrar(clinicaId, luna(ana, canino));
    const { tutorId: _t, ...base } = luna(ana, canino);
    const resultados = await Promise.allSettled(
      ['Café', 'Negro'].map((color) =>
        enPeticion(clinicaId, () =>
          servicio.editar(actorDe(clinicaId), mascotaId, { ...base, color, version: 1 }),
        ),
      ),
    );
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      resultados.filter(
        (r) => r.status === 'rejected' && r.reason instanceof VersionEnConflictoError,
      ),
    ).toHaveLength(1);
    expect((await admin.mascota.findUniqueOrThrow({ where: { id: mascotaId } })).version).toBe(2);
  });

  it('Transferencia: cambia el tutor, guarda el historial y escribe TUTOR_ACTUALIZADO (CAMBIO_DE_TUTOR) en la misma transacción', async () => {
    const { clinicaId, ana, carlos, canino } = await clinicaNueva();
    const { mascotaId, numeroHistoria } = await registrar(clinicaId, luna(ana, canino));
    const vista = await enPeticion(clinicaId, () =>
      servicio.cambiarTutor(actorDe(clinicaId), mascotaId, { tutorId: carlos, version: 1 }),
    );
    expect(vista).toMatchObject({ tutorId: carlos, numeroHistoria, version: 2 });
    expect(vista.historialDeTutor).toHaveLength(1);
    const historial = await admin.mascotaTutorHistorial.findMany({ where: { mascotaId } });
    expect(historial).toMatchObject([
      { clinicaId, tutorAnteriorId: ana, tutorNuevoId: carlos, cambiadoPor: RECEPCIONISTA_ID },
    ]);
    const eventos = await admin.outboxEvento.findMany({
      where: { tipoEvento: 'TUTOR_ACTUALIZADO' },
    });
    expect(eventos).toHaveLength(1);
    expect(eventos[0].routingKey).toBe('pacientes.tutor.actualizado');
    const datos = (
      eventos[0].sobre as {
        datos: { motivo: string; mascotaId: string; tutor: { tutorId: string } };
      }
    ).datos;
    expect(datos).toMatchObject({
      motivo: 'CAMBIO_DE_TUTOR',
      mascotaId,
      tutor: { tutorId: carlos },
    });
  });

  it('Atomicidad: si el outbox falla al escribir el aviso, el rollback real deja la mascota con su tutor y sin historial', async () => {
    const { clinicaId, ana, carlos, canino } = await clinicaNueva();
    const { mascotaId } = await registrar(clinicaId, luna(ana, canino));
    outboxFalla.activo = true;
    await expect(
      enPeticion(clinicaId, () =>
        servicio.cambiarTutor(actorDe(clinicaId), mascotaId, { tutorId: carlos, version: 1 }),
      ),
    ).rejects.toThrow();
    const fila = await admin.mascota.findUniqueOrThrow({ where: { id: mascotaId } });
    expect(fila).toMatchObject({ tutorId: ana, version: 1 });
    expect(await admin.mascotaTutorHistorial.count({ where: { mascotaId } })).toBe(0);
    expect(await admin.outboxEvento.count()).toBe(0);
  });

  it('el historial de tutor no admite un cambio de un tutor a sí mismo (CHECK) ni filas de una mascota inexistente (FK)', async () => {
    const { clinicaId, ana, canino } = await clinicaNueva();
    const { mascotaId } = await registrar(clinicaId, luna(ana, canino));
    const fila = (mascota: string, anterior: string, nuevo: string) =>
      admin.mascotaTutorHistorial.create({
        data: {
          id: randomUUID(),
          clinicaId,
          mascotaId: mascota,
          tutorAnteriorId: anterior,
          tutorNuevoId: nuevo,
          cambiadoPor: RECEPCIONISTA_ID,
        },
      });
    await expect(fila(mascotaId, ana, ana)).rejects.toThrow();
    await expect(fila(randomUUID(), ana, randomUUID())).rejects.toThrow();
  });
});
