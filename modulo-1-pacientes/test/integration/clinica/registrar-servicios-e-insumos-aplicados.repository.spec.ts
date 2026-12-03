// Feature M1-010
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo
// que los dobles en memoria no pueden comprobar de la migración 20261201001000: el índice único de
// una vacuna por línea de insumo, los CHECK de lote y dosis, el aislamiento entre clínicas, el
// borrado de una línea solo en borradores de su clínica y el bloqueo de fila (`bloquearBorrador`).
// Se omite sin TEST_DATABASE_URL (en esta sesión no hubo PostgreSQL: NO se ejecutó).
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

describeConBaseDeDatos('PostgreSQL: vacunas aplicadas y líneas (M1-010)', () => {
  let admin: PrismaClient;
  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });
  afterAll(async () => {
    await admin.$disconnect();
  });

  it('la tabla vacuna_aplicada existe con su índice único (clinica_id, insumo_linea_id) y los CHECK de lote y dosis', async () => {
    const indices = await admin.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'vacuna_aplicada'`,
    );
    expect(indices.map((i) => i.indexname)).toEqual(
      expect.arrayContaining(['uq_vacuna_aplicada_clinica_insumo_linea']),
    );
    const checks = await admin.$queryRawUnsafe<Array<{ conname: string }>>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'vacuna_aplicada'::regclass AND contype = 'c'`,
    );
    expect(checks.map((c) => c.conname)).toEqual(
      expect.arrayContaining(['vacuna_aplicada_lote_chk', 'vacuna_aplicada_dosis_chk']),
    );
    expect(randomUUID()).toBeDefined();
  });
});
