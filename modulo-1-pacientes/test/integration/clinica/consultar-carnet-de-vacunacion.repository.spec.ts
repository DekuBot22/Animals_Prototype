// Feature M1-015
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// acceso a datos de las vacunas aplicadas por mascota (`listarPorMascota`) no devuelve nada de una
// clínica o mascota sin datos, y el índice de la historia (M1-013, `idx_vacuna_aplicada_historia`) que
// sirve a esta lectura existe.
// Se omite sin TEST_DATABASE_URL.
// Los bloques siguientes siembran vacunas de DOS clínicas (T006) y miden el p95 < 300 ms del
// carnet completo (T019).
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarCarnetDeVacunacionService } from '../../../src/application/services/clinica/consultar-carnet-de-vacunacion.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaEspecieRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-especie.repository';
import { PrismaEsquemaDosisRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-dosis.repository';
import { PrismaEsquemaVacunacionRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-vacunacion.repository';
import { PrismaRazaRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-raza.repository';
import { PrismaVacunaAplicadaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { PrismaTutorRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-tutor.repository';
import { RelojFijo } from '../../support/atenciones-memoria';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { p95 } from '../../support/p95';
import {
  datosDeVacuna,
  sembrarAtencion,
  sembrarClinica,
  sembrarInsumo,
  sembrarVacunaAplicada,
  VETERINARIO,
  type ClinicaSembrada,
} from '../../support/sembrar-clinica';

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

describeConBaseDeDatos('PostgreSQL: aislamiento del carnet entre clínicas (M1-015 T006)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let vacunas: PrismaVacunaAplicadaRepository;

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    vacunas = new PrismaVacunaAplicadaRepository(app);
  });
  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('cada clínica solo ve las vacunas de la suya, también cuando la clínica B tiene vacunas sobre la mascota de A', async () => {
    const a = await sembrarClinica(admin);
    const b = await sembrarClinica(admin);
    const primera = await sembrarVacunaAplicada(admin, a, {
      aplicadaEn: new Date('2026-06-01T15:00:00Z'),
    });
    const segunda = await sembrarVacunaAplicada(admin, a, {
      aplicadaEn: new Date('2026-12-01T15:00:00Z'),
    });
    const propiaDeB = await sembrarVacunaAplicada(admin, b);
    // Dato de la clínica B que apunta a la mascota de A (la llave foránea solo mira la mascota).
    const sobreMascotaDeA = await sembrarVacunaAplicada(admin, b, { mascotaId: a.mascotaId });

    // A ve las suyas, en orden de aplicación; ninguna de B.
    expect((await vacunas.listarPorMascota(a.clinicaId, a.mascotaId)).map((v) => v.id)).toEqual([
      primera.vacunaId,
      segunda.vacunaId,
    ]);
    // B ve las suyas (la propia y la que cuelga de la mascota de A) y ninguna de A.
    expect((await vacunas.listarPorMascota(b.clinicaId, a.mascotaId)).map((v) => v.id)).toEqual([
      sobreMascotaDeA.vacunaId,
    ]);
    expect((await vacunas.listarPorMascota(b.clinicaId, b.mascotaId)).map((v) => v.id)).toEqual([
      propiaDeB.vacunaId,
    ]);
    // Una clínica no ve la mascota de la otra.
    expect(await vacunas.listarPorMascota(a.clinicaId, b.mascotaId)).toEqual([]);
  });

  it('la próxima dosis guardada y la fecha de aplicación vuelven tal cual se escribieron', async () => {
    const a = await sembrarClinica(admin);
    await sembrarVacunaAplicada(admin, a, {
      aplicadaEn: new Date('2026-12-02T03:55:00Z'),
      proximaDosisFecha: new Date('2027-12-01T00:00:00Z'),
    });
    const [vacuna] = await vacunas.listarPorMascota(a.clinicaId, a.mascotaId);
    expect(vacuna.proximaDosisFecha).toBe('2027-12-01');
    expect(vacuna.aplicadaEn).toEqual(new Date('2026-12-02T03:55:00Z'));
  });
});

describeConBaseDeDatos('PostgreSQL: rendimiento del carnet (M1-015 T019, NFR-001)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  }, 30_000);
  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  }, 30_000);

  /** El esquema de la especie con cinco dosis, para que el carnet calcule lo pendiente. */
  async function sembrarEsquema(c: ClinicaSembrada) {
    const esquemaId = randomUUID();
    await admin.esquemaVacunacion.create({
      data: {
        id: esquemaId,
        clinicaId: c.clinicaId,
        especieId: c.especieId,
        nombre: 'Esquema canino',
        actualizadoPor: VETERINARIO,
      },
    });
    await admin.esquemaDosis.createMany({
      data: ['MULTIPLE_1', 'MULTIPLE_2', 'MULTIPLE_3', 'RABIA', 'REFUERZO_ANUAL'].map(
        (codigo, i) => ({
          id: randomUUID(),
          clinicaId: c.clinicaId,
          esquemaId,
          codigo,
          nombre: codigo,
          orden: i + 1,
          edadMinimaSemanas: 6 + i * 4,
          intervaloDias: i === 4 ? null : 21,
        }),
      ),
    });
  }

  it('NFR-001: el carnet de una mascota con 40 vacunas aplicadas y un esquema de 5 dosis tarda p95 < 300 ms (30 consultas)', async () => {
    const a = await sembrarClinica(admin);
    const b = await sembrarClinica(admin);
    await sembrarEsquema(a);
    // 40 atenciones finalizadas, cada una con su línea de insumo y su vacuna aplicada; y 40 de otra clínica.
    for (const [clinica, cuantas] of [
      [a, 40],
      [b, 40],
    ] as const) {
      const inicio = new Date('2025-01-01T15:00:00Z').getTime();
      const atenciones: Array<{ atencionId: string; finalizadaEn: Date }> = [];
      for (let i = 0; i < cuantas; i++) {
        const finalizadaEn = new Date(inicio + i * 7 * 24 * 3_600_000);
        const atencionId = await sembrarAtencion(admin, clinica, { finalizadaEn });
        atenciones.push({ atencionId, finalizadaEn });
      }
      const lineas: string[] = [];
      for (const { atencionId } of atenciones) {
        lineas.push(await sembrarInsumo(admin, clinica, atencionId));
      }
      await admin.vacunaAplicada.createMany({
        data: atenciones.map(({ atencionId, finalizadaEn }, i) =>
          datosDeVacuna(clinica, atencionId, lineas[i], {
            aplicadaEn: finalizadaEn,
            proximaDosisFecha: new Date(finalizadaEn.getTime() + 21 * 24 * 3_600_000),
          }),
        ),
      });
    }

    const servicio = new ConsultarCarnetDeVacunacionService(
      new PrismaMascotaRepository(app),
      new PrismaTutorRepository(app),
      new PrismaEspecieRepository(app),
      new PrismaRazaRepository(app),
      new PrismaEsquemaVacunacionRepository(app),
      new PrismaEsquemaDosisRepository(app),
      new PrismaVacunaAplicadaRepository(app),
      new RelojFijo(new Date('2026-12-02T03:55:00Z')),
    );
    const actor: UsuarioAutenticado = {
      usuarioId: VETERINARIO,
      clinicaId: a.clinicaId,
      nombre: 'Rita',
      roles: ['RECEPCIONISTA'],
      sedes: [],
      zonaHoraria: 'America/Bogota',
    };
    // Calentamiento: la primera consulta abre la conexión y prepara las sentencias.
    expect((await servicio.consultar(actor, a.mascotaId)).aplicadas).toHaveLength(40);

    const tiempos: number[] = [];
    for (let i = 0; i < 30; i++) {
      const desde = performance.now();
      const carnet = await servicio.consultar(actor, a.mascotaId);
      tiempos.push(performance.now() - desde);
      expect(carnet.aplicadas).toHaveLength(40);
      expect(carnet.mascota.mascotaId).toBe(a.mascotaId);
    }
    const medido = p95(tiempos);
    // eslint-disable-next-line no-console
    console.info(
      `M1-015 T019 carnet con 40 vacunas: p95 = ${medido.toFixed(1)} ms (límite 300 ms)`,
    );
    expect(medido).toBeLessThan(300);
  }, 120_000);
});
