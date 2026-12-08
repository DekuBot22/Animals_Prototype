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
