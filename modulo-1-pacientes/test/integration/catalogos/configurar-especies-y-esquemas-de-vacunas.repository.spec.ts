// Feature M1-001
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de especies y esquemas con su acceso a datos Prisma. Comprueba lo que los dobles en
// memoria no pueden: la siembra idempotente (ON CONFLICT DO NOTHING) también en paralelo, los
// índices únicos (código de especie, `lower(nombre)` de raza), los CHECK, el control de versión, el
// reemplazo atómico del esquema (rollback real) y el aislamiento entre clínicas. Se omite sin
// TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`: si el acceso a datos consulta sin filtrar por clínica,
// la prueba falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConfigurarEspeciesYEsquemasDeVacunasService } from '../../../src/application/services/catalogos/configurar-especies-y-esquemas-de-vacunas.service';
import { DosisDuplicadaError } from '../../../src/domain/errors/dosis-duplicada.error';
import { EspecieDuplicadaError } from '../../../src/domain/errors/especie-duplicada.error';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { RazaDuplicadaError } from '../../../src/domain/errors/raza-duplicada.error';
import { DosisEsquema } from '../../../src/domain/model/catalogos/esquema-vacunacion';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { EsquemaDosisRepositoryPort } from '../../../src/domain/ports/out/catalogos/esquema-dosis.repository.port';
import { PrismaEspecieRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-especie.repository';
import { PrismaEsquemaDosisRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-dosis.repository';
import { PrismaEsquemaVacunacionRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-vacunacion.repository';
import { PrismaRazaRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-raza.repository';
import { PrismaVacunaAplicadaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import {
  datosDeVacuna,
  sembrarAtencion,
  sembrarClinica,
  sembrarInsumo,
} from '../../support/sembrar-clinica';

const ADMIN_ID = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: especies y esquemas de vacunas (M1-001)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: ConfigurarEspeciesYEsquemasDeVacunasService;
  let dosisFalla: { activo: boolean };

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: ADMIN_ID,
    clinicaId,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });
  const dosis = (dosisCodigo: string, orden: number, intervaloDias?: number) => ({
    dosisCodigo,
    nombre: dosisCodigo,
    orden,
    edadMinimaSemanas: 6,
    intervaloDias,
  });
  const especieDe = async (clinicaId: string, codigo: string) =>
    (await servicio.listarEspecies(actorDe(clinicaId), { incluirInactivas: true })).items.find(
      (e) => e.codigo === codigo,
    )!;

  /** Una instancia nueva del servicio: cada una "ve" la clínica por primera vez (otro proceso). */
  const nuevoServicio = (dosisRepo?: EsquemaDosisRepositoryPort) =>
    new ConfigurarEspeciesYEsquemasDeVacunasService(
      new TransaccionPrisma(app),
      new PrismaEspecieRepository(app),
      new PrismaRazaRepository(app),
      new PrismaEsquemaVacunacionRepository(app),
      dosisRepo ?? new PrismaEsquemaDosisRepository(app),
      new GeneradorIdCrypto(),
    );

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);

    dosisFalla = { activo: false };
    const real = new PrismaEsquemaDosisRepository(app);
    servicio = nuevoServicio({
      listar: (c, e, tx) => real.listar(c, e, tx),
      guardar: async (c, e, d, tx) => {
        await real.guardar(c, e, d, tx);
        if (dosisFalla.activo) throw new Error('la base se cayó a mitad del guardado');
      },
    });
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  beforeEach(async () => {
    await admin.$executeRawUnsafe(
      'TRUNCATE esquema_dosis, esquema_vacunacion, raza, especie CASCADE',
    );
    // Cada prueba arranca con un servicio sin memoria de qué clínicas ya sembró.
    const real = new PrismaEsquemaDosisRepository(app);
    servicio = nuevoServicio({
      listar: (c, e, tx) => real.listar(c, e, tx),
      guardar: async (c, e, d, tx) => {
        await real.guardar(c, e, d, tx);
        if (dosisFalla.activo) throw new Error('la base se cayó a mitad del guardado');
      },
    });
    dosisFalla.activo = false;
  });

  it('Siembra inicial: la primera consulta crea las seis especies y no se repite, ni desde varios procesos a la vez', async () => {
    const clinicaId = randomUUID();
    await Promise.all(
      Array.from({ length: 5 }, () =>
        nuevoServicio().listarEspecies(actorDe(clinicaId), { incluirInactivas: false }),
      ),
    );
    const filas = await admin.especie.findMany({
      where: { clinicaId },
      orderBy: { codigo: 'asc' },
    });
    expect(filas.map((f) => f.codigo)).toEqual([
      'AVE',
      'CANINO',
      'FELINO',
      'OTRO',
      'REPTIL',
      'ROEDOR',
    ]);
    expect(filas.every((f) => f.activa && f.version === 1)).toBe(true);
  });

  it('Siembra inicial: no pisa lo que el administrador ya cambió', async () => {
    const clinicaId = randomUUID();
    const canino = await especieDe(clinicaId, 'CANINO');
    await servicio.actualizarEspecie(actorDe(clinicaId), canino.especieId, {
      nombre: 'Perro',
      activa: false,
      version: canino.version,
    });
    await nuevoServicio().listarEspecies(actorDe(clinicaId), { incluirInactivas: true });
    const fila = await admin.especie.findFirstOrThrow({ where: { clinicaId, codigo: 'CANINO' } });
    expect(fila).toMatchObject({ nombre: 'Perro', activa: false, version: 2 });
  });

  it('el código de especie es único por clínica: ESPECIE_DUPLICADA (también en una carrera) y otra clínica sí puede repetirlo', async () => {
    const clinicaId = randomUUID();
    await servicio.crearEspecie(actorDe(clinicaId), { codigo: 'EQUINO', nombre: 'Equino' });
    await expect(
      servicio.crearEspecie(actorDe(clinicaId), { codigo: 'EQUINO', nombre: 'Caballo' }),
    ).rejects.toThrow(EspecieDuplicadaError);
    const resultados = await Promise.allSettled([
      nuevoServicio().crearEspecie(actorDe(clinicaId), { codigo: 'BOVINO', nombre: 'Bovino' }),
      nuevoServicio().crearEspecie(actorDe(clinicaId), { codigo: 'BOVINO', nombre: 'Vaca' }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult).toMatchObject({
      reason: expect.any(EspecieDuplicadaError),
    });
    await expect(
      servicio.crearEspecie(actorDe(randomUUID()), { codigo: 'EQUINO', nombre: 'Equino' }),
    ).resolves.toMatchObject({ codigo: 'EQUINO' });
  });

  it('Raza duplicada: el índice lower(nombre) rechaza Criollo/criollo aunque la raza esté inactiva; otra especie sí puede', async () => {
    const clinicaId = randomUUID();
    const canino = await especieDe(clinicaId, 'CANINO');
    const felino = await especieDe(clinicaId, 'FELINO');
    const criollo = await servicio.crearRaza(actorDe(clinicaId), canino.especieId, {
      nombre: 'Criollo',
    });
    await expect(
      servicio.crearRaza(actorDe(clinicaId), canino.especieId, { nombre: 'CRIOLLO' }),
    ).rejects.toThrow(RazaDuplicadaError);
    await servicio.actualizarRaza(actorDe(clinicaId), criollo.razaId, {
      nombre: 'Criollo',
      activa: false,
      version: criollo.version,
    });
    await expect(
      servicio.crearRaza(actorDe(clinicaId), canino.especieId, { nombre: 'criollo' }),
    ).rejects.toThrow(RazaDuplicadaError);
    await servicio.crearRaza(actorDe(clinicaId), felino.especieId, { nombre: 'Criollo' });

    // Sin pasar por el caso de uso (una carrera): el índice único de la base es quien rechaza.
    await expect(
      admin.raza.create({
        data: { id: randomUUID(), clinicaId, especieId: canino.especieId, nombre: 'cRiOlLo' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('Desactivar raza: la fila se conserva con activa = false y no se ofrece', async () => {
    const clinicaId = randomUUID();
    const ave = await especieDe(clinicaId, 'AVE');
    const raza = await servicio.crearRaza(actorDe(clinicaId), ave.especieId, { nombre: 'Canario' });
    await servicio.actualizarRaza(actorDe(clinicaId), raza.razaId, {
      nombre: 'Canario',
      activa: false,
      version: raza.version,
    });
    expect(await admin.raza.findUniqueOrThrow({ where: { id: raza.razaId } })).toMatchObject({
      activa: false,
      version: 2,
    });
    const ofrecidas = await servicio.listarEspecies(actorDe(clinicaId), {
      incluirInactivas: false,
    });
    expect(ofrecidas.items.find((e) => e.codigo === 'AVE')!.razas).toEqual([]);
  });

  it('control de versión: de dos ediciones con la misma versión solo una gana', async () => {
    const clinicaId = randomUUID();
    const ave = await especieDe(clinicaId, 'AVE');
    const cambio = (nombre: string) =>
      nuevoServicio().actualizarEspecie(actorDe(clinicaId), ave.especieId, {
        nombre,
        activa: true,
        version: ave.version,
      });
    const resultados = await Promise.allSettled([cambio('Ave A'), cambio('Ave B')]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      (resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason,
    ).toBeInstanceOf(VersionEnConflictoError);
    expect((await admin.especie.findUniqueOrThrow({ where: { id: ave.especieId } })).version).toBe(
      2,
    );
  });

  it('Guardar esquema: queda con sus dosis, el autor y la hora de la base; el código de dosis es único por esquema', async () => {
    const clinicaId = randomUUID();
    const canino = await especieDe(clinicaId, 'CANINO');
    const r = await servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
      nombre: 'Esquema canino',
      dosis: [dosis('MULTIPLE', 1, 21), dosis('RABIA', 2, 365)],
    });
    expect(r).toMatchObject({ version: 1, actualizadoEn: expect.stringMatching(/-05:00$/) });
    const cabecera = await admin.esquemaVacunacion.findFirstOrThrow({ where: { clinicaId } });
    expect(cabecera).toMatchObject({
      actualizadoPor: ADMIN_ID,
      version: 1,
      nombre: 'Esquema canino',
    });
    const [{ reciente }] = await admin.$queryRaw<Array<{ reciente: boolean }>>`
      SELECT (actualizado_en <= now() AND now() - actualizado_en < interval '1 minute') AS reciente
        FROM esquema_vacunacion WHERE id = ${cabecera.id}::uuid`;
    expect(reciente).toBe(true);
    await expect(
      admin.esquemaDosis.create({
        data: {
          id: randomUUID(),
          clinicaId,
          esquemaId: cabecera.id,
          codigo: 'RABIA',
          nombre: 'Rabia 2',
          orden: 3,
          edadMinimaSemanas: 0,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('Código repetido: DOSIS_DUPLICADA y el esquema anterior queda igual en la base', async () => {
    const clinicaId = randomUUID();
    const canino = await especieDe(clinicaId, 'CANINO');
    const v1 = await servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('RABIA', 1, 365)],
    });
    await expect(
      servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
        nombre: 'Nuevo',
        version: v1.version,
        dosis: [dosis('RABIA', 1, 365), dosis('RABIA', 2, 30)],
      }),
    ).rejects.toThrow(DosisDuplicadaError);
    expect(await servicio.obtenerEsquema(actorDe(clinicaId), canino.especieId)).toEqual(v1);
  });

  it('NFR-001: si el guardado falla a mitad, la transacción deja la cabecera y las dosis anteriores', async () => {
    const clinicaId = randomUUID();
    const canino = await especieDe(clinicaId, 'CANINO');
    const v1 = await servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('RABIA', 1, 365)],
    });
    dosisFalla.activo = true;
    await expect(
      servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
        nombre: 'Nuevo',
        version: v1.version,
        dosis: [dosis('RABIA', 1, 90), dosis('TRIPLE', 2, 21)],
      }),
    ).rejects.toThrow('la base se cayó');
    dosisFalla.activo = false;
    expect(await servicio.obtenerEsquema(actorDe(clinicaId), canino.especieId)).toEqual(v1);
    expect(await admin.esquemaDosis.count({ where: { clinicaId } })).toBe(1);
  });

  it('Caso límite: quitar una dosis la deja inactiva con su id; el intervalo nulo se guarda como NULL', async () => {
    const clinicaId = randomUUID();
    const canino = await especieDe(clinicaId, 'CANINO');
    const v1 = await servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('MULTIPLE', 1, 21), dosis('ULTIMA', 2)],
    });
    const antes = await admin.esquemaDosis.findMany({ where: { clinicaId } });
    await servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
      nombre: 'Esquema',
      version: v1.version,
      dosis: [dosis('ULTIMA', 1)],
    });
    const despues = await admin.esquemaDosis.findMany({ where: { clinicaId } });
    expect(despues).toHaveLength(2);
    const multiple = despues.find((d) => d.codigo === 'MULTIPLE')!;
    expect(multiple).toMatchObject({ activa: false, intervaloDias: 21 });
    expect(multiple.id).toBe(antes.find((d) => d.codigo === 'MULTIPLE')!.id);
    expect(despues.find((d) => d.codigo === 'ULTIMA')).toMatchObject({
      activa: true,
      intervaloDias: null,
    });
  });

  it('los CHECK de la migración rechazan datos fuera de regla', async () => {
    const clinicaId = randomUUID();
    const canino = await especieDe(clinicaId, 'CANINO');
    await servicio.reemplazarEsquema(actorDe(clinicaId), canino.especieId, {
      nombre: 'Esquema',
      dosis: [dosis('RABIA', 1, 365)],
    });
    const esquema = await admin.esquemaVacunacion.findFirstOrThrow({ where: { clinicaId } });
    await expect(
      admin.especie.create({ data: { id: randomUUID(), clinicaId, codigo: 'mal', nombre: 'X' } }),
    ).rejects.toThrow(/especie_codigo_formato_check/);
    const base = {
      clinicaId,
      esquemaId: esquema.id,
      nombre: 'X',
      orden: 1,
      edadMinimaSemanas: 0,
    };
    await expect(
      admin.esquemaDosis.create({
        data: { ...base, id: randomUUID(), codigo: 'A1', edadMinimaSemanas: -1 },
      }),
    ).rejects.toThrow(/esquema_dosis_edad_minima_check/);
    await expect(
      admin.esquemaDosis.create({
        data: { ...base, id: randomUUID(), codigo: 'A2', intervaloDias: 0 },
      }),
    ).rejects.toThrow(/esquema_dosis_intervalo_check/);
    await expect(
      admin.esquemaDosis.create({ data: { ...base, id: randomUUID(), codigo: 'A3', orden: 0 } }),
    ).rejects.toThrow(/esquema_dosis_orden_check/);
  });

  it('aislamiento: una clínica no ve ni toca el catálogo de otra', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const caninoA = await especieDe(a, 'CANINO');
    const razaA = await servicio.crearRaza(actorDe(a), caninoA.especieId, { nombre: 'Pastor' });
    await servicio.reemplazarEsquema(actorDe(a), caninoA.especieId, {
      nombre: 'Esquema A',
      dosis: [dosis('RABIA', 1, 365)],
    });

    const caninoB = await especieDe(b, 'CANINO');
    expect(caninoB.especieId).not.toBe(caninoA.especieId);
    expect(caninoB.razas).toEqual([]);
    await expect(
      servicio.actualizarEspecie(actorDe(b), caninoA.especieId, {
        nombre: 'X',
        activa: false,
        version: 1,
      }),
    ).rejects.toMatchObject({ codigo: 'ESPECIE_NO_ENCONTRADA' });
    await expect(
      servicio.actualizarRaza(actorDe(b), razaA.razaId, { nombre: 'X', activa: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'RAZA_NO_ENCONTRADA' });
    await expect(servicio.obtenerEsquema(actorDe(b), caninoA.especieId)).rejects.toMatchObject({
      codigo: 'ESPECIE_NO_ENCONTRADA',
    });
    // El esquema de A sigue intacto.
    expect((await servicio.obtenerEsquema(actorDe(a), caninoA.especieId)).nombre).toBe('Esquema A');
  });

  it('SC-002 (T032): reemplazar el esquema no mueve la próxima dosis ya guardada, ni en la vacuna aplicada ni en su línea', async () => {
    // Una clínica con su mascota y su vacuna aplicada, con la próxima dosis YA calculada (2027-12-01).
    const c = await sembrarClinica(admin);
    const actor = actorDe(c.clinicaId);
    const canino = await especieDe(c.clinicaId, 'CANINO');
    expect(canino.especieId).toBe(c.especieId);
    let esquema = await servicio.reemplazarEsquema(actor, canino.especieId, {
      nombre: 'Esquema canino',
      dosis: [dosis('RABIA', 1, 365)],
    });
    const aplicadaEn = new Date('2026-12-02T03:55:00Z');
    const proxima = new Date('2027-12-01T00:00:00Z');
    const atencionId = await sembrarAtencion(admin, c, { finalizadaEn: aplicadaEn });
    const insumoLineaId = await sembrarInsumo(admin, c, atencionId, { proximaDosisFecha: proxima });
    const vacuna = datosDeVacuna(c, atencionId, insumoLineaId, {
      aplicadaEn,
      proximaDosisFecha: proxima,
    });
    await admin.vacunaAplicada.create({ data: vacuna });

    const acceso = new PrismaVacunaAplicadaRepository(app);
    const leer = async () => ({
      vacuna: await admin.vacunaAplicada.findUniqueOrThrow({ where: { id: vacuna.id } }),
      linea: await admin.atencionInsumo.findUniqueOrThrow({ where: { id: insumoLineaId } }),
      porElAcceso: (await acceso.listarPorMascota(c.clinicaId, c.mascotaId)).map((v) => [
        v.id,
        v.proximaDosisFecha,
      ]),
    });
    const antes = await leer();
    expect(antes.porElAcceso).toEqual([[vacuna.id, '2027-12-01']]);

    // Se reemplaza el esquema varias veces con otro intervalo: el esquema sí cambia, la fecha guardada no.
    for (const intervalo of [21, 30, 60, 90]) {
      esquema = await servicio.reemplazarEsquema(actor, canino.especieId, {
        nombre: 'Esquema canino',
        version: esquema.version,
        dosis: [dosis('RABIA', 1, intervalo)],
      });
      const guardada = await admin.esquemaDosis.findFirstOrThrow({
        where: { clinicaId: c.clinicaId, codigo: 'RABIA' },
      });
      expect(guardada.intervaloDias).toBe(intervalo);
      expect(await leer()).toEqual(antes);
    }

    // También si la dosis sale del esquema (queda inactiva) y si se reemplaza directo con los accesos a datos.
    esquema = await servicio.reemplazarEsquema(actor, canino.especieId, {
      nombre: 'Esquema canino',
      version: esquema.version,
      dosis: [dosis('OTRA', 1, 10)],
    });
    expect(
      (
        await admin.esquemaDosis.findFirstOrThrow({
          where: { clinicaId: c.clinicaId, codigo: 'RABIA' },
        })
      ).activa,
    ).toBe(false);
    expect(await leer()).toEqual(antes);

    const cabeceras = new PrismaEsquemaVacunacionRepository(app);
    const dosisRepo = new PrismaEsquemaDosisRepository(app);
    await new TransaccionPrisma(app).ejecutar(async (tx) => {
      const cabecera = (await cabeceras.buscarPorEspecie(c.clinicaId, c.especieId, tx))!;
      expect(
        await cabeceras.guardar(
          {
            id: cabecera.id,
            clinicaId: c.clinicaId,
            especieId: c.especieId,
            nombre: 'Esquema reemplazado a mano',
            version: cabecera.version,
          },
          ADMIN_ID,
          tx,
        ),
      ).toBe(true);
      const actuales = await dosisRepo.listar(c.clinicaId, cabecera.id, tx);
      await dosisRepo.guardar(
        c.clinicaId,
        cabecera.id,
        actuales.map((d) => new DosisEsquema({ ...d, intervaloDias: 7, activa: true })),
        tx,
      );
    });
    expect(
      (await admin.esquemaDosis.findMany({ where: { clinicaId: c.clinicaId } })).every(
        (d) => d.intervaloDias === 7 && d.activa,
      ),
    ).toBe(true);
    expect(await leer()).toEqual(antes);
  });

  it('el verificador de aislamiento detecta una consulta sin clinicaId (la prueba no es vacía)', async () => {
    await expect(app.especie.findMany()).rejects.toThrow(/clinicaId/);
    await expect(app.esquemaDosis.findMany({ where: { esquemaId: randomUUID() } })).rejects.toThrow(
      /clinicaId/,
    );
  });
});
