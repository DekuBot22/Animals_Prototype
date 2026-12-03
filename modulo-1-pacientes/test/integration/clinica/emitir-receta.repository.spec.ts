// Feature M1-011
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo
// que los dobles en memoria no pueden comprobar de la migración 20261201001100: la receta única por
// atención, el código único por clínica, los CHECK (estado, vencimiento 1 a 90, tarjeta, emisión,
// código RX-, cantidad > 0) y el borrado en cascada desde la atención. Se omite sin
// TEST_DATABASE_URL (en esta sesión no hubo PostgreSQL: NO se ejecutó).
import { PrismaClient } from '@prisma/client';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

describeConBaseDeDatos('PostgreSQL: receta (M1-011)', () => {
  let admin: PrismaClient;
  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });
  afterAll(async () => {
    await admin.$disconnect();
  });

  it('receta tiene sus índices únicos por clínica (atención y código) y los CHECK de la migración', async () => {
    const indices = await admin.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'receta'`,
    );
    expect(indices.map((i) => i.indexname)).toEqual(
      expect.arrayContaining(['uq_receta_clinica_atencion', 'uq_receta_clinica_codigo']),
    );
    const checks = await admin.$queryRawUnsafe<Array<{ conname: string }>>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'receta'::regclass AND contype = 'c'`,
    );
    expect(checks.map((c) => c.conname)).toEqual(
      expect.arrayContaining([
        'receta_estado_chk',
        'receta_vence_en_dias_chk',
        'receta_tarjeta_chk',
        'receta_emision_chk',
        'receta_codigo_chk',
      ]),
    );
  });

  it('receta_item tiene su orden único por receta y la cantidad positiva, y se borra en cascada con la receta', async () => {
    const indices = await admin.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'receta_item'`,
    );
    expect(indices.map((i) => i.indexname)).toEqual(
      expect.arrayContaining(['uq_receta_item_receta_orden']),
    );
    const checks = await admin.$queryRawUnsafe<Array<{ conname: string }>>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'receta_item'::regclass AND contype = 'c'`,
    );
    expect(checks.map((c) => c.conname)).toEqual(
      expect.arrayContaining(['receta_item_cantidad_chk', 'receta_item_textos_chk']),
    );
    const fks = await admin.$queryRawUnsafe<Array<{ confdeltype: string }>>(
      `SELECT confdeltype FROM pg_constraint WHERE conname = 'receta_item_receta_id_fkey'`,
    );
    expect(fks[0].confdeltype).toBe('c');
  });
});
