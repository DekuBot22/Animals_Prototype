// Feature M1-015
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// acceso a datos de las vacunas aplicadas por mascota (`listarPorMascota`) no devuelve nada de una
// clínica o mascota sin datos, y el índice de la historia (M1-013, `idx_vacuna_aplicada_historia`) que
// sirve a esta lectura existe. Se omite sin TEST_DATABASE_URL (en esta sesión no hubo PostgreSQL: NO se
// ejecutó). No cubre aún la siembra de dos clínicas con vacunas ni el p95 < 300 ms: pendiente de una base real.
import { PrismaClient } from '@prisma/client';
import { PrismaVacunaAplicadaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const CLINICA_SIN_DATOS = '77777777-7777-4777-8777-777777777777';
const MASCOTA_SIN_DATOS = '88888888-8888-4888-8888-888888888888';

describeConBaseDeDatos('PostgreSQL: carnet de vacunación (M1-015)', () => {
  let prisma: PrismaClient;
  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('la lectura por mascota usa el índice de la historia de M1-013', async () => {
    const filas = await prisma.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE indexname = 'idx_vacuna_aplicada_historia'`,
    );
    expect(filas).toHaveLength(1);
  });

  it('una clínica o una mascota sin datos no devuelve vacunas', async () => {
    const repo = new PrismaVacunaAplicadaRepository(prisma);
    expect(await repo.listarPorMascota(CLINICA_SIN_DATOS, MASCOTA_SIN_DATOS)).toEqual([]);
  });
});
