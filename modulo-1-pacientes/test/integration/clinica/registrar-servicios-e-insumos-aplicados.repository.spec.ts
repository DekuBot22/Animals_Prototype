// Feature M1-010
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo
// que los dobles en memoria no pueden comprobar de la migración 20261201001000: el índice único de
// una vacuna por línea de insumo, los CHECK de lote y dosis, el aislamiento entre clínicas, el
// borrado de una línea solo en borradores de su clínica y el bloqueo de fila (`bloquearBorrador`).
// Se omite sin TEST_DATABASE_URL.
// El segundo bloque (T008 y T015) siembra DOS clínicas y comprueba que cada acceso a datos solo lee y escribe
// lo de su clínica; la segunda mitad de cada prueba usa la clínica ajena con los identificadores de
// la primera: si un `where` pierde `clinicaId`, la prueba falla.
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  LineaInsumo,
  LineaServicio,
} from '../../../src/domain/model/clinica/linea-servicio-insumo';
import { VacunaAplicada } from '../../../src/domain/model/clinica/vacuna-aplicada';
import { PrismaAtencionInsumoRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-insumo.repository';
import { PrismaAtencionServicioRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-servicio.repository';
import { PrismaAtencionRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-atencion.repository';
import { PrismaVacunaAplicadaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import {
  SEDE,
  sembrarAtencion,
  sembrarClinica,
  sembrarInsumo,
  sembrarVacunaAplicada,
  VETERINARIO,
} from '../../support/sembrar-clinica';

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

  describe('CHECK atencion_insumo_lote_chk (insumos sin lote)', () => {
    // Inserta una línea en una transacción que SIEMPRE se revierte (no deja datos). Con
    // `session_replication_role = replica` no se disparan las claves foráneas, de modo que solo
    // se evalúan los CHECK; hace falta un usuario con ese permiso (el de las pruebas de docker).
    const REVERTIR = 'REVERTIR_PRUEBA';
    async function insertarLinea(
      loteId: string | null,
      codigoLote: string | null,
    ): Promise<'aceptada' | 'rechazada'> {
      try {
        await admin.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
          await tx.$executeRawUnsafe(
            `INSERT INTO atencion_insumo (id, clinica_id, atencion_id, producto_id, lote_id, codigo_lote, nombre, categoria_producto, unidad, cantidad, facturable, precio_base, categoria_impuesto)
             VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, 'Jeringa', 'INSUMO', 'UN', 1, true, 0, 'GENERAL')`,
            randomUUID(),
            randomUUID(),
            randomUUID(),
            randomUUID(),
            loteId,
            codigoLote,
          );
          throw new Error(REVERTIR);
        });
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : String(error);
        if (mensaje.includes(REVERTIR)) return 'aceptada';
        if (mensaje.includes('atencion_insumo_lote_chk')) return 'rechazada';
        throw error;
      }
      return 'aceptada';
    }

    it('acepta lote_id y codigo_lote ambos nulos (producto sin manejo de lote)', async () => {
      expect(await insertarLinea(null, null)).toBe('aceptada');
    });

    it('acepta lote_id y codigo_lote ambos con valor (producto con lote)', async () => {
      expect(await insertarLinea(randomUUID(), 'L-2026-001')).toBe('aceptada');
    });

    it('rechaza lote_id con valor y codigo_lote nulo', async () => {
      expect(await insertarLinea(randomUUID(), null)).toBe('rechazada');
    });

    it('rechaza lote_id nulo y codigo_lote con valor', async () => {
      expect(await insertarLinea(null, 'L-2026-001')).toBe('rechazada');
    });

    it.each([[''], ['   ']])(
      'rechaza un codigo_lote vacío o solo espacios (%j)',
      async (codigo) => {
        expect(await insertarLinea(randomUUID(), codigo)).toBe('rechazada');
      },
    );
  });
});

describeConBaseDeDatos(
  'PostgreSQL: aislamiento entre clínicas de lo aplicado (M1-010 T008, T015)',
  () => {
    let admin: PrismaClient;
    let app: PrismaClient;
    let transaccion: TransaccionPrisma;
    let vacunas: PrismaVacunaAplicadaRepository;
    let servicios: PrismaAtencionServicioRepository;
    let insumos: PrismaAtencionInsumoRepository;
    let atenciones: PrismaAtencionRepository;

    beforeAll(() => {
      admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      transaccion = new TransaccionPrisma(app);
      vacunas = new PrismaVacunaAplicadaRepository(app);
      servicios = new PrismaAtencionServicioRepository(app);
      insumos = new PrismaAtencionInsumoRepository(app);
      atenciones = new PrismaAtencionRepository(app);
    });
    afterAll(async () => {
      await admin.$disconnect();
      await app.$disconnect();
    });

    const lineaDeServicio = (clinicaId: string, atencionId: string, servicioId: string) =>
      new LineaServicio({
        id: randomUUID(),
        clinicaId,
        atencionId,
        servicioId,
        codigo: 'URG-001',
        nombre: 'Urgencia',
        categoriaServicio: 'URGENCIA',
        cantidad: 1,
        precioBase: null,
        categoriaImpuesto: 'GENERAL',
        requiereConsentimiento: false,
      });
    const servicioEnCatalogo = async (clinicaId: string) => {
      const id = randomUUID();
      await admin.servicio.create({
        data: {
          id,
          clinicaId,
          codigo: 'URG-001',
          nombre: 'Urgencia',
          categoria: 'URGENCIA',
          duracionMin: 30,
          agendable: true,
          requiereConsentimiento: false,
          precioBase: '95000.00',
          categoriaImpuesto: 'GENERAL',
          creadoPor: VETERINARIO,
          actualizadoPor: VETERINARIO,
        },
      });
      return id;
    };

    it('las vacunas aplicadas de cada clínica son solo suyas: listar por mascota y por atención, con los ids de la otra, no devuelve nada', async () => {
      const a = await sembrarClinica(admin);
      const b = await sembrarClinica(admin);
      const delA = await sembrarVacunaAplicada(admin, a);
      const delB = await sembrarVacunaAplicada(admin, b);

      expect((await vacunas.listarPorMascota(a.clinicaId, a.mascotaId)).map((v) => v.id)).toEqual([
        delA.vacunaId,
      ]);
      expect((await vacunas.listarPorMascota(b.clinicaId, b.mascotaId)).map((v) => v.id)).toEqual([
        delB.vacunaId,
      ]);
      // La clínica B pregunta por la mascota y la atención de A (y al revés): no las ve.
      expect(await vacunas.listarPorMascota(b.clinicaId, a.mascotaId)).toEqual([]);
      expect(await vacunas.listarPorMascota(a.clinicaId, b.mascotaId)).toEqual([]);
      expect(await vacunas.listarPorAtencion(b.clinicaId, delA.atencionId)).toEqual([]);
      expect(await vacunas.listarPorAtencion(a.clinicaId, delB.atencionId)).toEqual([]);
      expect(
        (await vacunas.listarPorAtencion(a.clinicaId, delA.atencionId)).map((v) => v.id),
      ).toEqual([delA.vacunaId]);
    });

    it('agregar una vacuna aplicada la deja en su clínica y no aparece en la otra', async () => {
      const a = await sembrarClinica(admin);
      const b = await sembrarClinica(admin);
      const atencionId = await sembrarAtencion(admin, a, {
        finalizadaEn: new Date('2026-12-02T04:40:00Z'),
      });
      const insumoLineaId = await sembrarInsumo(admin, a, atencionId);
      const vacuna = new VacunaAplicada({
        id: randomUUID(),
        clinicaId: a.clinicaId,
        sedeId: SEDE,
        mascotaId: a.mascotaId,
        atencionId,
        insumoLineaId,
        productoId: randomUUID(),
        nombreVacuna: 'Vacuna antirrábica',
        loteId: randomUUID(),
        codigoLote: 'L-2027-003',
        dosisCodigo: 'RABIA',
        dosisNombre: 'Rabia anual',
        aplicadaEn: new Date('2026-12-02T04:40:00Z'),
        proximaDosisFecha: '2027-12-02',
        veterinarioId: VETERINARIO,
        veterinarioNombre: 'Dra. Laura Gómez',
      });
      await transaccion.ejecutar((tx) => vacunas.agregar(vacuna, tx));
      expect(await vacunas.listarPorMascota(a.clinicaId, a.mascotaId)).toHaveLength(1);
      expect(await vacunas.listarPorMascota(b.clinicaId, a.mascotaId)).toEqual([]);
      expect(await admin.vacunaAplicada.count({ where: { clinicaId: b.clinicaId } })).toBe(0);
    });

    it('las líneas de servicio de cada clínica son solo suyas: listar, quitar y congelar el precio con la otra clínica no las toca', async () => {
      const a = await sembrarClinica(admin);
      const b = await sembrarClinica(admin);
      const atencionA = await sembrarAtencion(admin, a);
      const servicioA = await servicioEnCatalogo(a.clinicaId);
      const linea = lineaDeServicio(a.clinicaId, atencionA, servicioA);
      await servicios.agregar(linea);

      expect((await servicios.listarPorAtencion(a.clinicaId, atencionA)).map((l) => l.id)).toEqual([
        linea.id,
      ]);
      expect(await servicios.listarPorAtencion(b.clinicaId, atencionA)).toEqual([]);

      // La clínica B no puede quitarla ni congelarle el precio, aunque conozca los ids de A.
      expect(await servicios.eliminar(b.clinicaId, atencionA, linea.id)).toBe(false);
      await servicios.congelarPrecios(b.clinicaId, atencionA, new Map([[linea.id, '1.00']]));
      const intacta = await admin.atencionServicio.findUniqueOrThrow({ where: { id: linea.id } });
      expect(intacta.precioBase).toBeNull();

      // La clínica dueña sí: congela y quita (la atención es un borrador).
      await servicios.congelarPrecios(a.clinicaId, atencionA, new Map([[linea.id, '95000.00']]));
      expect(
        (
          await admin.atencionServicio.findUniqueOrThrow({ where: { id: linea.id } })
        ).precioBase?.toFixed(2),
      ).toBe('95000.00');
      expect(await servicios.eliminar(a.clinicaId, atencionA, linea.id)).toBe(true);
      expect(await admin.atencionServicio.count({ where: { id: linea.id } })).toBe(0);
    });

    it('las líneas de insumo de cada clínica son solo suyas: listar y quitar con la otra clínica no las toca', async () => {
      const a = await sembrarClinica(admin);
      const b = await sembrarClinica(admin);
      const atencionA = await sembrarAtencion(admin, a);
      const linea = new LineaInsumo({
        id: randomUUID(),
        clinicaId: a.clinicaId,
        atencionId: atencionA,
        productoId: randomUUID(),
        loteId: randomUUID(),
        codigoLote: 'L2309A',
        nombre: 'Meloxicam inyectable 2 ml',
        categoriaProducto: 'MEDICAMENTO',
        unidad: 'AMPOLLA',
        cantidad: '1.00',
        facturable: true,
        precioBase: '18000.00',
        categoriaImpuesto: 'EXCLUIDO',
        dosisCodigo: null,
        proximaDosisFecha: null,
      });
      await insumos.agregar(linea);

      expect((await insumos.listarPorAtencion(a.clinicaId, atencionA)).map((l) => l.id)).toEqual([
        linea.id,
      ]);
      expect(await insumos.listarPorAtencion(b.clinicaId, atencionA)).toEqual([]);
      expect(await insumos.eliminar(b.clinicaId, atencionA, linea.id)).toBe(false);
      expect(await admin.atencionInsumo.count({ where: { id: linea.id } })).toBe(1);
      expect(await insumos.eliminar(a.clinicaId, atencionA, linea.id)).toBe(true);
      expect(await admin.atencionInsumo.count({ where: { id: linea.id } })).toBe(0);
    });

    it('una línea de una atención ya finalizada no se quita ni se le congela el precio (BR-001), ni siquiera su propia clínica', async () => {
      const a = await sembrarClinica(admin);
      const atencionA = await sembrarAtencion(admin, a, {
        finalizadaEn: new Date('2026-12-02T04:40:00Z'),
      });
      const servicioA = await servicioEnCatalogo(a.clinicaId);
      const lineaServicio = lineaDeServicio(a.clinicaId, atencionA, servicioA);
      await servicios.agregar(lineaServicio);
      const lineaInsumoId = await sembrarInsumo(admin, a, atencionA);

      expect(await servicios.eliminar(a.clinicaId, atencionA, lineaServicio.id)).toBe(false);
      await servicios.congelarPrecios(
        a.clinicaId,
        atencionA,
        new Map([[lineaServicio.id, '1.00']]),
      );
      expect(
        (await admin.atencionServicio.findUniqueOrThrow({ where: { id: lineaServicio.id } }))
          .precioBase,
      ).toBeNull();
      expect(await insumos.eliminar(a.clinicaId, atencionA, lineaInsumoId)).toBe(false);
      expect(await admin.atencionInsumo.count({ where: { id: lineaInsumoId } })).toBe(1);
    });

    it('el bloqueo del borrador (bloquearBorrador) solo prospera para la clínica dueña y mientras sea borrador', async () => {
      const a = await sembrarClinica(admin);
      const b = await sembrarClinica(admin);
      const borrador = await sembrarAtencion(admin, a);
      const finalizada = await sembrarAtencion(admin, a, {
        finalizadaEn: new Date('2026-12-02T04:40:00Z'),
      });
      await transaccion.ejecutar(async (tx) => {
        expect(await atenciones.bloquearBorrador(b.clinicaId, borrador, tx)).toBe(false);
        expect(await atenciones.bloquearBorrador(a.clinicaId, finalizada, tx)).toBe(false);
        expect(await atenciones.bloquearBorrador(a.clinicaId, borrador, tx)).toBe(true);
      });
    });
  },
);
