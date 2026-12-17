// Feature M1-014
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo que
// los dobles en memoria no pueden comprobar de la migración 20261201001400: el índice por atención, los
// CHECK (texto de 10 a 2000, autor), la hora `now()` por defecto, la llave foránea RESTRICT con la
// atención, el disparador que rechaza UPDATE y DELETE (FR-003) y que el acceso a datos no devuelve nada
// de una clínica sin datos.
// Se omite sin TEST_DATABASE_URL.
// El segundo bloque (T007 y T013) siembra atenciones y adendas de DOS clínicas y comprueba que
// cada una solo ve las suyas (también cuando una adenda de la clínica B cuelga de una atención de A) y que
// un UPDATE y un DELETE reales fallan con el disparador.
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaAdendaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-adenda.repository';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { sembrarAtencion, sembrarClinica, VETERINARIO } from '../../support/sembrar-clinica';

const CLINICA_SIN_DATOS = '77777777-7777-4777-8777-777777777777';
const ATENCION_SIN_DATOS = '88888888-8888-4888-8888-888888888888';

describeConBaseDeDatos('PostgreSQL: adenda (M1-014)', () => {
  let admin: PrismaClient;
  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });
  afterAll(async () => {
    await admin.$disconnect();
  });

  it('tiene su índice por clínica y atención, los CHECK del texto y del autor y la hora now() por defecto', async () => {
    const indices = await admin.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'adenda'`,
    );
    expect(indices.map((i) => i.indexname)).toContain('idx_adenda_atencion');
    const checks = await admin.$queryRawUnsafe<Array<{ conname: string }>>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'adenda'::regclass AND contype = 'c'`,
    );
    expect(checks.map((c) => c.conname)).toEqual(
      expect.arrayContaining(['adenda_texto_chk', 'adenda_autor_nombre_chk']),
    );
    const [columna] = await admin.$queryRawUnsafe<Array<{ column_default: string }>>(
      `SELECT column_default FROM information_schema.columns WHERE table_name = 'adenda' AND column_name = 'creada_en'`,
    );
    expect(columna.column_default).toMatch(/now\(\)/);
  });

  it('la llave foránea con la atención es RESTRICT (una atención con adendas no se borra)', async () => {
    const llaves = await admin.$queryRawUnsafe<Array<{ conname: string; confdeltype: string }>>(
      `SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'adenda'::regclass AND contype = 'f'`,
    );
    expect(llaves).toEqual([{ conname: 'adenda_atencion_id_fkey', confdeltype: 'r' }]);
  });

  it('el disparador rechaza UPDATE y DELETE de una adenda (FR-003)', async () => {
    const disparadores = await admin.$queryRawUnsafe<Array<{ tgname: string; tgtype: number }>>(
      `SELECT tgname, tgtype FROM pg_trigger WHERE tgrelid = 'adenda'::regclass AND NOT tgisinternal`,
    );
    expect(disparadores.map((d) => d.tgname)).toEqual(['adenda_inmutable']);
    // tgtype: bit 1 = por fila, bit 2 = BEFORE, bit 8 = DELETE, bit 16 = UPDATE.
    const tipo = disparadores[0].tgtype;
    expect(tipo & 1).toBe(1);
    expect(tipo & 2).toBe(2);
    expect(tipo & 8).toBe(8);
    expect(tipo & 16).toBe(16);
  });

  it('el acceso a datos no devuelve adendas de una clínica o atención sin datos', async () => {
    const repo = new PrismaAdendaRepository(admin);
    expect(await repo.listarPorAtenciones(CLINICA_SIN_DATOS, [ATENCION_SIN_DATOS])).toEqual([]);
    expect(await repo.listarPorAtenciones(CLINICA_SIN_DATOS, [])).toEqual([]);
  });
});

describeConBaseDeDatos(
  'PostgreSQL: aislamiento entre clínicas de la adenda (M1-014 T007, T013)',
  () => {
    let admin: PrismaClient;
    let app: PrismaClient;
    let adendas: PrismaAdendaRepository;

    beforeAll(() => {
      admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      adendas = new PrismaAdendaRepository(app);
    });
    afterAll(async () => {
      await admin.$disconnect();
      await app.$disconnect();
    });

    const nueva = (clinicaId: string, atencionId: string, texto: string) => ({
      id: randomUUID(),
      clinicaId,
      atencionId,
      texto,
      autorId: VETERINARIO,
      autorNombre: 'Dra. Laura Gómez',
    });
    const FINALIZADA_EN = new Date('2026-12-02T04:40:00Z');
    /** Una clínica con una atención finalizada. */
    const clinicaConAtencion = async () => {
      const c = await sembrarClinica(admin);
      const atencionId = await sembrarAtencion(admin, c, { finalizadaEn: FINALIZADA_EN });
      return { c, atencionId };
    };

    it('crear guarda la adenda en su clínica, con la hora de la base, y listar solo devuelve las de esa clínica', async () => {
      const a = await clinicaConAtencion();
      const b = await clinicaConAtencion();
      const deA = await adendas.crear(
        nueva(a.c.clinicaId, a.atencionId, 'Corrección del peso: 12,8 kg'),
      );
      const deB = await adendas.crear(nueva(b.c.clinicaId, b.atencionId, 'Aclaración de la dosis'));
      // La hora la pone la base (`now()`): se compara con la hora de la base, no con la de esta máquina.
      const [{ ahora }] = await admin.$queryRaw<Array<{ ahora: Date }>>`SELECT now() AS ahora`;
      expect(Math.abs(deA.creadaEn.getTime() - ahora.getTime())).toBeLessThan(60_000);

      expect(
        (await adendas.listarPorAtenciones(a.c.clinicaId, [a.atencionId])).map((x) => x.id),
      ).toEqual([deA.id]);
      expect(
        (await adendas.listarPorAtenciones(b.c.clinicaId, [b.atencionId])).map((x) => x.id),
      ).toEqual([deB.id]);
      // La clínica B con la atención de A (y al revés): nada.
      expect(await adendas.listarPorAtenciones(b.c.clinicaId, [a.atencionId])).toEqual([]);
      expect(await adendas.listarPorAtenciones(a.c.clinicaId, [b.atencionId])).toEqual([]);
      // Con las dos atenciones a la vez, cada clínica sigue viendo solo lo suyo.
      expect(
        (await adendas.listarPorAtenciones(a.c.clinicaId, [a.atencionId, b.atencionId])).map(
          (x) => x.id,
        ),
      ).toEqual([deA.id]);
      expect(
        (await adendas.listarPorAtenciones(b.c.clinicaId, [a.atencionId, b.atencionId])).map(
          (x) => x.id,
        ),
      ).toEqual([deB.id]);
    });

    it('una adenda de la clínica B que cuelga de una atención de A no aparece en la lista de A', async () => {
      const a = await clinicaConAtencion();
      const b = await sembrarClinica(admin);
      const propia = await adendas.crear(
        nueva(a.c.clinicaId, a.atencionId, 'Adenda de la clínica A'),
      );
      // Dato ajeno sobre la atención de A (la llave foránea solo mira la atención, no la clínica).
      const ajena = await adendas.crear(nueva(b.clinicaId, a.atencionId, 'Adenda de la clínica B'));

      expect(
        (await adendas.listarPorAtenciones(a.c.clinicaId, [a.atencionId])).map((x) => x.id),
      ).toEqual([propia.id]);
      expect(
        (await adendas.listarPorAtenciones(b.clinicaId, [a.atencionId])).map((x) => x.id),
      ).toEqual([ajena.id]);
    });

    it('las adendas de una atención salen en el orden en que se crearon', async () => {
      const a = await clinicaConAtencion();
      const primera = await adendas.crear(
        nueva(a.c.clinicaId, a.atencionId, 'Primera adenda escrita'),
      );
      const segunda = await adendas.crear(
        nueva(a.c.clinicaId, a.atencionId, 'Segunda adenda escrita'),
      );
      expect(
        (await adendas.listarPorAtenciones(a.c.clinicaId, [a.atencionId])).map((x) => x.id),
      ).toEqual([primera.id, segunda.id]);
    });

    it('un UPDATE y un DELETE reales de una adenda fallan con el disparador (FR-003) y la adenda queda igual', async () => {
      const a = await clinicaConAtencion();
      const adenda = await adendas.crear(
        nueva(a.c.clinicaId, a.atencionId, 'Texto original de la adenda'),
      );
      await expect(
        admin.$executeRawUnsafe(
          `UPDATE adenda SET texto = 'Texto cambiado a escondidas' WHERE id = $1::uuid`,
          adenda.id,
        ),
      ).rejects.toThrow(/Una adenda no se edita ni se borra/);
      await expect(
        admin.$executeRawUnsafe(`DELETE FROM adenda WHERE id = $1::uuid`, adenda.id),
      ).rejects.toThrow(/Una adenda no se edita ni se borra/);
      const [guardada] = await adendas.listarPorAtenciones(a.c.clinicaId, [a.atencionId]);
      expect(guardada.texto).toBe('Texto original de la adenda');
      // Y la atención con adendas no se puede borrar (llave foránea RESTRICT).
      await expect(admin.atencion.delete({ where: { id: a.atencionId } })).rejects.toThrow();
    });
  },
);
