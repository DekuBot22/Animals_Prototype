// Feature M1-003
// Feature M1-004
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de tutores con su acceso a datos Prisma y el outbox real. Comprueba lo que los dobles
// en memoria no pueden: el índice único (clinica_id, tipo, número) también en una carrera, los CHECK
// del documento, `f_sin_tildes` y el índice GIN trigram de la búsqueda, el aislamiento entre
// clínicas, la atomicidad del cambio con su `TUTOR_ACTUALIZADO` en `outbox_evento` (rollback real)
// y el rendimiento de la búsqueda con 50.000 tutores (NFR-002). Se omite sin TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GestionarTutoresService } from '../../../src/application/services/registro/gestionar-tutores.service';
import { DocumentoDuplicadoError } from '../../../src/domain/errors/documento-duplicado.error';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { OutboxPort } from '../../../src/domain/ports/out/outbox.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { TutorEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/tutor-eventos.outbox';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { PrismaTutorRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-tutor.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const RECEPCIONISTA_ID = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: tutores (M1-003)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: GestionarTutoresService;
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
  const comando = (cambios: Record<string, unknown> = {}) => ({
    tipoDocumento: 'CC',
    numeroDocumento: '1082345678',
    nombres: 'Ana',
    apellidos: 'Pérez',
    email: 'ana@example.com',
    telefono: '3001234567',
    ...cambios,
  });
  const edicion = (version: number, cambios: Record<string, unknown> = {}) => ({
    ...comando({ aceptaRecordatorios: true }),
    version,
    ...cambios,
  });
  const eventosDe = (clinicaId: string) =>
    admin.outboxEvento
      .findMany({ where: { tipoEvento: 'TUTOR_ACTUALIZADO' } })
      .then((filas) =>
        filas.filter((f) => (f.sobre as { clinicaId: string }).clinicaId === clinicaId),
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
    servicio = new GestionarTutoresService(
      new TransaccionPrisma(app),
      new PrismaTutorRepository(app),
      new TutorEventosOutbox(new FabricaSobres(contexto), outbox),
      new GeneradorIdCrypto(),
      new PrismaMascotaRepository(app),
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  beforeEach(async () => {
    await admin.$executeRawUnsafe('TRUNCATE tutor CASCADE');
    await admin.$executeRawUnsafe('DELETE FROM outbox_evento');
    outboxFalla.activo = false;
  });

  it('Registro: se guarda sin autorización, con auditoría y sin evento', async () => {
    const clinicaId = randomUUID();
    const { tutorId } = await servicio.registrar(actorDe(clinicaId), comando());
    const fila = await admin.tutor.findUniqueOrThrow({ where: { id: tutorId } });
    expect(fila).toMatchObject({
      clinicaId,
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      aceptaRecordatorios: false,
      version: 1,
      creadoPor: RECEPCIONISTA_ID,
      actualizadoPor: RECEPCIONISTA_ID,
    });
    expect(await eventosDe(clinicaId)).toHaveLength(0);
  });

  it('Documento repetido: el índice único rechaza el segundo, también en una carrera; otra clínica sí puede', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    await servicio.registrar(actorDe(a), comando());
    await expect(servicio.registrar(actorDe(a), comando({ nombres: 'Otra' }))).rejects.toThrow(
      DocumentoDuplicadoError,
    );
    const resultados = await Promise.allSettled(
      [1, 2, 3, 4].map(() =>
        servicio.registrar(actorDe(a), comando({ numeroDocumento: '5555555' })),
      ),
    );
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      resultados.filter(
        (r) => r.status === 'rejected' && r.reason instanceof DocumentoDuplicadoError,
      ),
    ).toHaveLength(3);
    await servicio.registrar(actorDe(b), comando());
    expect(await admin.tutor.count({ where: { clinicaId: a, numeroDocumento: '5555555' } })).toBe(
      1,
    );
  });

  it('los CHECK de la migración rechazan lo que el dominio ya rechaza (la base es la última defensa)', async () => {
    const insertar = (
      tipo: string,
      numero: string,
      apellidos: string | null,
      telefono: string | null = null,
    ) =>
      admin.$executeRaw`
        INSERT INTO tutor (id, clinica_id, tipo_documento, numero_documento, nombres, apellidos, telefono, creado_por, actualizado_por)
        VALUES (${randomUUID()}::uuid, ${randomUUID()}::uuid, ${tipo}, ${numero}, 'X', ${apellidos}, ${telefono}, ${randomUUID()}::uuid, ${randomUUID()}::uuid)`;
    await expect(insertar('CC', '12AB', 'P')).rejects.toThrow();
    await expect(insertar('CC', '1234', 'P')).rejects.toThrow();
    await expect(insertar('NIT', '12345678', null)).rejects.toThrow();
    await expect(insertar('NIT', '900123456', 'P')).rejects.toThrow();
    await expect(insertar('CC', '12345', null)).rejects.toThrow();
    await expect(insertar('CE', 'ab12', 'P')).rejects.toThrow();
    await expect(insertar('DNI', '12345', 'P')).rejects.toThrow();
    await expect(insertar('CC', '12345', 'P', '123456')).rejects.toThrow();
    await expect(insertar('CC', '12345', 'P', '3001234567')).resolves.toBe(1);
    await expect(insertar('NIT', '900123456', null)).resolves.toBe(1);
  });

  it('La búsqueda ignora tildes y mayúsculas, busca por nombre, apellido y documento, y se pagina', async () => {
    const clinicaId = randomUUID();
    await servicio.registrar(
      actorDe(clinicaId),
      comando({ nombres: 'José Ángel', apellidos: 'Muñoz Pérez' }),
    );
    await servicio.registrar(
      actorDe(clinicaId),
      comando({ numeroDocumento: '1090000001', nombres: 'Luis', apellidos: 'Gómez' }),
    );
    const nombres = async (q: string) =>
      (await servicio.buscar(actorDe(clinicaId), { q })).items.map((t) => t.nombres);
    for (const q of ['jose angel', 'JOSÉ ÁNGEL', 'munoz', 'MUÑOZ', 'perez', 'Pérez']) {
      expect(await nombres(q)).toEqual(['José Ángel']);
    }
    expect(await nombres('1082345')).toEqual(['José Ángel']);
    expect(await nombres('gomez')).toEqual(['Luis']);
    expect(await nombres('zzz')).toEqual([]);
    const pagina = await servicio.buscar(actorDe(clinicaId), {
      q: '10',
      pagina: '2',
      tamanoPagina: '1',
    });
    expect(pagina).toMatchObject({ total: 2, pagina: 2 });
    expect(pagina.items).toHaveLength(1);
  });

  it('el texto buscado es literal: % _ y comillas no actúan como comodines ni como SQL', async () => {
    const clinicaId = randomUUID();
    await servicio.registrar(actorDe(clinicaId), comando());
    for (const q of ['%%', '__', "a' OR '1'='1", 'a!%']) {
      expect((await servicio.buscar(actorDe(clinicaId), { q })).total).toBe(0);
    }
  });

  it('Aislamiento: la búsqueda y la edición solo ven los tutores de la clínica del token', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const { tutorId } = await servicio.registrar(actorDe(a), comando());
    expect((await servicio.buscar(actorDe(b), { q: 'Ana' })).total).toBe(0);
    await expect(
      enPeticion(b, () => servicio.editar(actorDe(b), tutorId, edicion(1))),
    ).rejects.toMatchObject({ codigo: 'TUTOR_NO_ENCONTRADO' });
  });

  it('Retirar autorización: el cambio y su TUTOR_ACTUALIZADO quedan en la misma transacción, con la routing key del contrato', async () => {
    const clinicaId = randomUUID();
    const { tutorId } = await servicio.registrar(
      actorDe(clinicaId),
      comando({ aceptaRecordatorios: true }),
    );
    const editado = await enPeticion(clinicaId, () =>
      servicio.editar(actorDe(clinicaId), tutorId, edicion(1, { aceptaRecordatorios: false })),
    );
    expect(editado).toMatchObject({ version: 2, aceptaRecordatorios: false });
    const eventos = await eventosDe(clinicaId);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      routingKey: 'pacientes.tutor.actualizado',
      publicadoEn: null,
    });
    expect(
      (eventos[0].sobre as { datos: { tutor: { aceptaRecordatorios: boolean } } }).datos.tutor
        .aceptaRecordatorios,
    ).toBe(false);
  });

  it('Cambio sin efecto en contacto: corregir solo la dirección no escribe evento', async () => {
    const clinicaId = randomUUID();
    const { tutorId } = await servicio.registrar(
      actorDe(clinicaId),
      comando({ aceptaRecordatorios: true }),
    );
    await enPeticion(clinicaId, () =>
      servicio.editar(
        actorDe(clinicaId),
        tutorId,
        edicion(1, { direccion: 'Calle 1', ciudad: 'Santa Marta' }),
      ),
    );
    expect(await eventosDe(clinicaId)).toHaveLength(0);
    expect(await admin.tutor.findUniqueOrThrow({ where: { id: tutorId } })).toMatchObject({
      direccion: 'Calle 1',
      version: 2,
    });
  });

  it('Atomicidad (T026): si el outbox falla, el cambio se revierte de verdad', async () => {
    const clinicaId = randomUUID();
    const { tutorId } = await servicio.registrar(
      actorDe(clinicaId),
      comando({ aceptaRecordatorios: true }),
    );
    outboxFalla.activo = true;
    await expect(
      enPeticion(clinicaId, () =>
        servicio.editar(actorDe(clinicaId), tutorId, edicion(1, { email: 'nuevo@example.com' })),
      ),
    ).rejects.toThrow('outbox');
    expect(await admin.tutor.findUniqueOrThrow({ where: { id: tutorId } })).toMatchObject({
      email: 'ana@example.com',
      version: 1,
    });
    expect(await eventosDe(clinicaId)).toHaveLength(0);
  });

  it('Edición concurrente: dos ediciones con la misma versión, solo una gana; la otra es VERSION_EN_CONFLICTO', async () => {
    const clinicaId = randomUUID();
    const { tutorId } = await servicio.registrar(actorDe(clinicaId), comando());
    const resultados = await Promise.allSettled(
      ['3100000001', '3100000002', '3100000003'].map((telefono) =>
        enPeticion(clinicaId, () =>
          servicio.editar(actorDe(clinicaId), tutorId, edicion(1, { telefono })),
        ),
      ),
    );
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      resultados.filter(
        (r) => r.status === 'rejected' && r.reason instanceof VersionEnConflictoError,
      ),
    ).toHaveLength(2);
    expect((await eventosDe(clinicaId)).length).toBe(1);
  });

  it('Cambiar el documento a uno ajeno es DOCUMENTO_DUPLICADO (índice único) y revierte; a uno libre, queda auditado', async () => {
    const clinicaId = randomUUID();
    await servicio.registrar(actorDe(clinicaId), comando({ numeroDocumento: '1090000001' }));
    const { tutorId } = await servicio.registrar(actorDe(clinicaId), comando());
    await expect(
      enPeticion(clinicaId, () =>
        servicio.editar(actorDe(clinicaId), tutorId, edicion(1, { numeroDocumento: '1090000001' })),
      ),
    ).rejects.toThrow(DocumentoDuplicadoError);
    expect((await admin.tutor.findUniqueOrThrow({ where: { id: tutorId } })).version).toBe(1);
    await enPeticion(clinicaId, () =>
      servicio.editar(actorDe(clinicaId), tutorId, edicion(1, { numeroDocumento: '1090000002' })),
    );
    expect(await admin.tutor.findUniqueOrThrow({ where: { id: tutorId } })).toMatchObject({
      numeroDocumento: '1090000002',
      actualizadoPor: RECEPCIONISTA_ID,
    });
  });

  it('T019: f_sin_tildes es inmutable y quita tildes; el índice GIN trigram existe', async () => {
    const [{ resultado }] = await admin.$queryRaw<Array<{ resultado: string }>>`
      SELECT f_sin_tildes('José Ángel Muñoz') AS resultado`;
    expect(resultado).toBe('Jose Angel Munoz');
    const [{ volatilidad }] = await admin.$queryRaw<Array<{ volatilidad: string }>>`
      SELECT provolatile::text AS volatilidad FROM pg_proc WHERE proname = 'f_sin_tildes'`;
    expect(volatilidad).toBe('i');
    const indices = await admin.$queryRaw<Array<{ indexdef: string }>>`
      SELECT indexdef FROM pg_indexes WHERE tablename = 'tutor' AND indexname = 'idx_tutor_busqueda_trgm'`;
    expect(indices).toHaveLength(1);
    expect(indices[0].indexdef).toMatch(/gin/i);
    expect(indices[0].indexdef).toMatch(/gin_trgm_ops/);
  });

  it('NFR-002: con 50.000 tutores la búsqueda tiene p95 < 300 ms y el planificador usa el índice trigram', async () => {
    const clinicaId = randomUUID();
    await admin.$executeRaw`
      INSERT INTO tutor (id, clinica_id, tipo_documento, numero_documento, nombres, apellidos, creado_por, actualizado_por)
      SELECT gen_random_uuid(), ${clinicaId}::uuid, 'CC', (10000000 + g)::text,
             (ARRAY['José','María','Ángel','Luisa','Camila','Andrés','Sofía','Mateo'])[1 + g % 8],
             (ARRAY['Pérez','Gómez','Muñoz','Rodríguez','Martínez','López'])[1 + g % 6] || ' ' || g,
             ${RECEPCIONISTA_ID}::uuid, ${RECEPCIONISTA_ID}::uuid
      FROM generate_series(1, 50000) AS g`;
    await admin.$executeRawUnsafe('ANALYZE tutor');
    const tiempos: number[] = [];
    for (const q of [
      'munoz 4',
      'JOSE',
      'rodriguez 12',
      '1000123',
      'sofia lopez',
      'camila gomez 77',
      'andres',
      'mateo martinez',
    ]) {
      for (let i = 0; i < 6; i += 1) {
        const inicio = performance.now();
        await servicio.buscar(actorDe(clinicaId), { q });
        tiempos.push(performance.now() - inicio);
      }
    }
    tiempos.sort((x, y) => x - y);
    const p95 = tiempos[Math.floor(tiempos.length * 0.95) - 1];
    expect(p95).toBeLessThan(300);
    // Con una búsqueda de 3 o más caracteres el plan usa el índice (con 2 la trigram no ayuda).
    const plan = await admin.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
      return tx.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
        `EXPLAIN SELECT id FROM tutor WHERE clinica_id = '${clinicaId}'::uuid
         AND lower(f_sin_tildes(nombres || ' ' || coalesce(apellidos, '') || ' ' || numero_documento)) LIKE lower(f_sin_tildes('%munoz%'))`,
      );
    });
    expect(plan.map((f) => f['QUERY PLAN']).join('\n')).toContain('idx_tutor_busqueda_trgm');
  }, 120_000);
});
