// Feature M1-014
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo que
// los dobles en memoria no pueden comprobar de la migración 20261201001400: el índice por atención, los
// CHECK (texto de 10 a 2000, autor), la hora `now()` por defecto, la llave foránea RESTRICT con la
// atención, el disparador que rechaza UPDATE y DELETE (FR-003) y que el acceso a datos no devuelve nada
// de una clínica sin datos. Se omite sin TEST_DATABASE_URL (en esta sesión no hubo PostgreSQL: NO se
// ejecutó). Falta, para una base real, sembrar atenciones de dos clínicas y probar que cada una solo ve
// sus adendas y que un UPDATE y un DELETE reales fallan con el disparador.
import { PrismaClient } from '@prisma/client';
import { PrismaAdendaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-adenda.repository';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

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
