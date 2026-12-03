// Feature M1-012
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo que
// los dobles en memoria no pueden comprobar de la migración 20261201001200: el índice por atención, los
// CHECK (tipo, tipo de firmante, relación solo de autorizados, textos, firma PNG de hasta 200 KB), la
// cascada desde la atención y que la línea de servicio no tenga llave foránea. Se omite sin
// TEST_DATABASE_URL (en esta sesión no hubo PostgreSQL: NO se ejecutó). El aislamiento por clínica del
// acceso a datos se cubre con la prueba de arquitectura (todo `where` lleva `clinicaId`) y los dobles.
import { PrismaClient } from '@prisma/client';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

describeConBaseDeDatos('PostgreSQL: consentimiento (M1-012)', () => {
  let admin: PrismaClient;
  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });
  afterAll(async () => {
    await admin.$disconnect();
  });

  it('tiene su índice por clínica y atención y los CHECK de la migración', async () => {
    const indices = await admin.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'consentimiento'`,
    );
    expect(indices.map((i) => i.indexname)).toContain('idx_consentimiento_atencion');
    const checks = await admin.$queryRawUnsafe<Array<{ conname: string }>>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'consentimiento'::regclass AND contype = 'c'`,
    );
    expect(checks.map((c) => c.conname)).toEqual(
      expect.arrayContaining([
        'consentimiento_tipo_chk',
        'consentimiento_firmante_tipo_chk',
        'consentimiento_relacion_chk',
        'consentimiento_textos_chk',
        'consentimiento_firma_chk',
      ]),
    );
  });

  it('se borra en cascada con la atención y la línea de servicio no es llave foránea', async () => {
    const llaves = await admin.$queryRawUnsafe<Array<{ conname: string; confdeltype: string }>>(
      `SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'consentimiento'::regclass AND contype = 'f'`,
    );
    expect(llaves).toEqual([{ conname: 'consentimiento_atencion_id_fkey', confdeltype: 'c' }]);
  });
});
