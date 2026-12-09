// Feature M1-013
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo que
// los dobles en memoria no pueden comprobar de la migración 20261201001300: los tres índices parciales o
// descendentes de la historia y que el acceso a datos de solo lectura no devuelve nada de otra clínica.
// Se omite sin TEST_DATABASE_URL (en esta sesión no hubo PostgreSQL: NO se ejecutó). No cubre aún la
// siembra de una clínica con datos ni el p95 < 400 ms con 200 atenciones: eso queda pendiente de una base real.
import { PrismaClient } from '@prisma/client';
import { PrismaHistoriaClinicaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-historia-clinica.repository';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const CLINICA_SIN_DATOS = '77777777-7777-4777-8777-777777777777';
const MASCOTA_SIN_DATOS = '88888888-8888-4888-8888-888888888888';

describeConBaseDeDatos('PostgreSQL: historia clínica (M1-013)', () => {
  let prisma: PrismaClient;
  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('crea los índices de la línea de tiempo, parciales donde solo entra lo definitivo', async () => {
    const filas = await prisma.$queryRawUnsafe<Array<{ indexname: string; indexdef: string }>>(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE indexname IN ('idx_atencion_historia', 'idx_vacuna_aplicada_historia', 'idx_receta_historia')`,
    );
    const por = Object.fromEntries(filas.map((f) => [f.indexname, f.indexdef]));
    expect(Object.keys(por).sort()).toEqual([
      'idx_atencion_historia',
      'idx_receta_historia',
      'idx_vacuna_aplicada_historia',
    ]);
    expect(por['idx_atencion_historia']).toMatch(
      /clinica_id, mascota_id, finalizada_en DESC, id DESC/,
    );
    expect(por['idx_atencion_historia']).toMatch(
      /(?:estado\)?::text = 'FINALIZADA'|estado = 'FINALIZADA'::text)/,
    );
    expect(por['idx_receta_historia']).toMatch(
      /(?:estado\)?::text = 'EMITIDA'|estado = 'EMITIDA'::text)/,
    );
  });

  it('el acceso a datos no devuelve registros de una clínica o mascota sin datos, y la curva sale vacía', async () => {
    const repo = new PrismaHistoriaClinicaRepository(prisma);
    const consulta = {
      clinicaId: CLINICA_SIN_DATOS,
      mascotaId: MASCOTA_SIN_DATOS,
      desde: null,
      hasta: null,
      limite: 20,
    };
    expect(await repo.atenciones(consulta)).toEqual({ total: 0, filas: [] });
    expect(await repo.vacunas(consulta)).toEqual({ total: 0, filas: [] });
    expect(await repo.recetas(consulta)).toEqual({ total: 0, filas: [] });
    expect(await repo.consentimientos(consulta)).toEqual({ total: 0, filas: [] });
    expect(await repo.curvaDePeso(CLINICA_SIN_DATOS, MASCOTA_SIN_DATOS)).toEqual([]);
  });
});
