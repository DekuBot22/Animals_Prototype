// Feature M1-013
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo que
// los dobles en memoria no pueden comprobar de la migración 20261201001300: los tres índices parciales o
// descendentes de la historia y que el acceso a datos de solo lectura no devuelve nada de otra clínica.
// Se omite sin TEST_DATABASE_URL.
// Los bloques siguientes siembran DOS clínicas con filas sobre la MISMA mascota (T006: cada acceso a datos solo
// ve las de su clínica) y miden el p95 de la primera página con 200 atenciones (T016, < 400 ms).
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarHistoriaClinicaService } from '../../../src/application/services/clinica/consultar-historia-clinica.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaAdendaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-adenda.repository';
import { PrismaHistoriaClinicaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-historia-clinica.repository';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { p95 } from '../../support/p95';
import {
  datosDeAtencion,
  SEDE,
  sembrarAtencion,
  sembrarClinica,
  sembrarVacunaAplicada,
  VETERINARIO,
  type ClinicaSembrada,
} from '../../support/sembrar-clinica';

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

describeConBaseDeDatos(
  'PostgreSQL: aislamiento de la historia entre clínicas (M1-013 T006)',
  () => {
    let admin: PrismaClient;
    let app: PrismaClient;
    let historia: PrismaHistoriaClinicaRepository;

    beforeAll(() => {
      admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      historia = new PrismaHistoriaClinicaRepository(app);
    });
    afterAll(async () => {
      await admin.$disconnect();
      await app.$disconnect();
    });

    const FIRMA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const consulta = (clinicaId: string, mascotaId: string) => ({
      clinicaId,
      mascotaId,
      desde: null,
      hasta: null,
      limite: 50,
    });

    const datosConsentimiento = (clinicaId: string, atencionId: string) => ({
      id: randomUUID(),
      clinicaId,
      atencionId,
      tipo: 'CIRUGIA',
      texto: 'Autorizo',
      firmanteNombre: 'Ana Pérez',
      firmanteTipoDocumento: 'CC',
      firmanteNumeroDocumento: '1020304050',
      firmanteTipo: 'TUTOR',
      firmaPng: FIRMA,
      firmadoEn: new Date('2026-12-02T04:40:00Z'),
      registradoPor: VETERINARIO,
    });

    /** Lo que una clínica tiene escrito sobre la mascota: atenciones, vacuna, receta y consentimiento. */
    async function sembrarHistoria(c: ClinicaSembrada, mascotaId: string, peso: string) {
      const finalizadaEn = new Date('2026-12-02T04:40:00Z');
      const finalizada = await sembrarAtencion(admin, c, {
        mascotaId,
        finalizadaEn,
        examenFisico: { peso_kg: peso },
      });
      const borrador = await sembrarAtencion(admin, c, { mascotaId });
      const vacuna = await sembrarVacunaAplicada(admin, c, { mascotaId });
      const recetaId = randomUUID();
      await admin.receta.create({
        data: {
          id: recetaId,
          clinicaId: c.clinicaId,
          sedeId: SEDE,
          atencionId: finalizada,
          codigo: 'RX-000001',
          mascotaId,
          tutorId: c.tutorId,
          veterinarioId: VETERINARIO,
          veterinarioNombre: 'Dra. Laura Gómez',
          tarjetaProfesional: 'TP-12345',
          estado: 'EMITIDA',
          emitidaEn: finalizadaEn,
          venceEnDias: 30,
          venceEn: new Date('2027-01-01T00:00:00Z'),
          creadoPor: VETERINARIO,
          actualizadoPor: VETERINARIO,
        },
      });
      const { id: consentimientoId } = await admin.consentimiento.create({
        data: datosConsentimiento(c.clinicaId, finalizada),
      });
      // Un consentimiento de una atención en borrador no es historia (FR-004).
      await admin.consentimiento.create({ data: datosConsentimiento(c.clinicaId, borrador) });
      // La vacuna trae su propia atención finalizada: son dos atenciones definitivas por clínica.
      return {
        atenciones: [finalizada, vacuna.atencionId].sort(),
        vacuna: vacuna.vacunaId,
        recetaId,
        consentimientoId,
        conPeso: finalizada,
      };
    }

    it('con filas de DOS clínicas sobre la misma mascota, cada clínica solo ve las suyas en las cuatro fuentes y en la curva de peso', async () => {
      const a = await sembrarClinica(admin);
      const b = await sembrarClinica(admin);
      // La clínica B tiene datos que apuntan a la mascota de A (datos corruptos o importados): no se mezclan.
      const deA = await sembrarHistoria(a, a.mascotaId, '12.40');
      const deB = await sembrarHistoria(b, a.mascotaId, '99.90');
      // La atención finalizada es de A. Solo el filtro de clínica del consentimiento excluye el de B.
      const cruzado = datosConsentimiento(b.clinicaId, deA.conPeso);
      await admin.consentimiento.create({ data: cruzado });

      const consultaA = consulta(a.clinicaId, a.mascotaId);
      const consultaB = consulta(b.clinicaId, a.mascotaId);

      const atencionesA = await historia.atenciones(consultaA);
      expect(atencionesA.total).toBe(2);
      expect(atencionesA.filas.map((x) => x.id).sort()).toEqual(deA.atenciones);
      const atencionesB = await historia.atenciones(consultaB);
      expect(atencionesB.total).toBe(2);
      expect(atencionesB.filas.map((x) => x.id).sort()).toEqual(deB.atenciones);

      const vacunasA = await historia.vacunas(consultaA);
      expect(vacunasA.filas.map((x) => x.id)).toEqual([deA.vacuna]);
      expect((await historia.vacunas(consultaB)).filas.map((x) => x.id)).toEqual([deB.vacuna]);

      const recetasA = await historia.recetas(consultaA);
      expect(recetasA.filas.map((x) => x.receta.id)).toEqual([deA.recetaId]);
      expect((await historia.recetas(consultaB)).filas.map((x) => x.receta.id)).toEqual([
        deB.recetaId,
      ]);

      const consentimientosA = await historia.consentimientos(consultaA);
      expect(consentimientosA.filas.map((x) => x.id)).not.toContain(cruzado.id);
      expect(consentimientosA.total).toBe(1);
      expect(consentimientosA.filas.map((x) => x.id)).toEqual([deA.consentimientoId]);
      expect((await historia.consentimientos(consultaB)).filas.map((x) => x.id)).toEqual([
        deB.consentimientoId,
      ]);

      const curvaA = await historia.curvaDePeso(a.clinicaId, a.mascotaId);
      expect(curvaA.map((p) => [p.atencionId, p.pesoKg])).toEqual([[deA.conPeso, '12.40']]);
      const curvaB = await historia.curvaDePeso(b.clinicaId, a.mascotaId);
      expect(curvaB.map((p) => [p.atencionId, p.pesoKg])).toEqual([[deB.conPeso, '99.90']]);
    });

    it('una clínica sin datos de esa mascota no recibe nada, aunque otra tenga su historia completa', async () => {
      const a = await sembrarClinica(admin);
      const vacia = await sembrarClinica(admin);
      await sembrarHistoria(a, a.mascotaId, '12.40');
      const c = consulta(vacia.clinicaId, a.mascotaId);
      expect(await historia.atenciones(c)).toEqual({ total: 0, filas: [] });
      expect(await historia.vacunas(c)).toEqual({ total: 0, filas: [] });
      expect(await historia.recetas(c)).toEqual({ total: 0, filas: [] });
      expect(await historia.consentimientos(c)).toEqual({ total: 0, filas: [] });
      expect(await historia.curvaDePeso(vacia.clinicaId, a.mascotaId)).toEqual([]);
    });
  },
);

describeConBaseDeDatos('PostgreSQL: rendimiento de la historia (M1-013 T016, NFR-001)', () => {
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

  it('NFR-001: la primera página de una mascota con 200 atenciones tarda p95 < 400 ms (30 consultas)', async () => {
    const a = await sembrarClinica(admin);
    const b = await sembrarClinica(admin);
    const inicio = new Date('2026-01-01T12:00:00Z').getTime();
    const hora = 3_600_000;
    // 200 atenciones finalizadas de la mascota (cada una, una hora después de la anterior), una de ellas
    // con peso; y otras 100 de otra clínica para que el filtro por clínica importe.
    await admin.atencion.createMany({
      data: Array.from({ length: 200 }, (_, i) => {
        const finalizadaEn = new Date(inicio + i * hora);
        return datosDeAtencion(a, {
          finalizadaEn,
          iniciadaEn: new Date(finalizadaEn.getTime() - 1_800_000),
          ...(i % 10 === 0 ? { examenFisico: { peso_kg: '12.40' } } : {}),
        });
      }),
    });
    await admin.atencion.createMany({
      data: Array.from({ length: 100 }, (_, i) =>
        datosDeAtencion(b, { finalizadaEn: new Date(inicio + i * hora) }),
      ),
    });
    for (let i = 0; i < 10; i++) {
      await sembrarVacunaAplicada(admin, a, { aplicadaEn: new Date(inicio + i * 24 * hora) });
    }

    const servicio = new ConsultarHistoriaClinicaService(
      new PrismaHistoriaClinicaRepository(app),
      new PrismaMascotaRepository(app),
      new PrismaAdendaRepository(app),
    );
    const actor: UsuarioAutenticado = {
      usuarioId: VETERINARIO,
      clinicaId: a.clinicaId,
      nombre: 'Dra. Laura Gómez',
      roles: ['VETERINARIO'],
      sedes: [],
      zonaHoraria: 'America/Bogota',
    };
    // Calentamiento: la primera consulta abre la conexión y prepara las sentencias.
    const calentamiento = await servicio.consultar(actor, a.mascotaId, {});
    expect(calentamiento.items).toHaveLength(20);
    // 200 atenciones y 10 más (cada vacuna trae la suya), más las 10 vacunas.
    expect(calentamiento.total).toBe(220);

    const tiempos: number[] = [];
    for (let i = 0; i < 30; i++) {
      const desde = performance.now();
      const vista = await servicio.consultar(actor, a.mascotaId, { pagina: 1 });
      tiempos.push(performance.now() - desde);
      expect(vista.items).toHaveLength(20);
      expect(vista.total).toBe(220);
    }
    const medido = p95(tiempos);
    // eslint-disable-next-line no-console
    console.info(
      `M1-013 T016 primera página con 220 registros: p95 = ${medido.toFixed(1)} ms (límite 400 ms)`,
    );
    expect(medido).toBeLessThan(400);
  }, 60_000);
});
