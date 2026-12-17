// Feature M1-011
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): lo
// que los dobles en memoria no pueden comprobar de la migración 20261201001100: la receta única por
// atención, el código único por clínica, los CHECK (estado, vencimiento 1 a 90, tarjeta, emisión,
// código RX-, cantidad > 0) y el borrado en cascada desde la atención.
// Se omite sin TEST_DATABASE_URL.
// El segundo bloque (T008 y T015) comprueba el aislamiento en lecturas, cambios e ítems
// con dos clínicas, y que `crear` escribe la clínica que recibe en la receta.
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ItemReceta } from '../../../src/domain/model/clinica/item-receta';
import { Receta } from '../../../src/domain/model/clinica/receta';
import { PrismaRecetaItemRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-receta-item.repository';
import { PrismaRecetaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-receta.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import {
  SEDE,
  sembrarAtencion,
  sembrarClinica,
  VETERINARIO,
  type ClinicaSembrada,
} from '../../support/sembrar-clinica';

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

describeConBaseDeDatos(
  'PostgreSQL: aislamiento entre clínicas de la receta (M1-011 T008, T015)',
  () => {
    let admin: PrismaClient;
    let app: PrismaClient;
    let transaccion: TransaccionPrisma;
    let recetas: PrismaRecetaRepository;
    let items: PrismaRecetaItemRepository;

    beforeAll(() => {
      admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      transaccion = new TransaccionPrisma(app);
      recetas = new PrismaRecetaRepository(app);
      items = new PrismaRecetaItemRepository(app);
    });
    afterAll(async () => {
      await admin.$disconnect();
      await app.$disconnect();
    });

    const borradorDe = (c: ClinicaSembrada, atencionId: string, cambios = {}): Receta =>
      new Receta({
        id: randomUUID(),
        clinicaId: c.clinicaId,
        sedeId: SEDE,
        atencionId,
        codigo: null,
        mascotaId: c.mascotaId,
        tutorId: c.tutorId,
        veterinarioId: VETERINARIO,
        veterinarioNombre: 'Dra. Laura Gómez',
        tarjetaProfesional: 'TP-12345',
        estado: 'BORRADOR',
        emitidaEn: null,
        venceEnDias: 30,
        venceEn: null,
        observaciones: 'Con comida',
        version: 1,
        ...cambios,
      });
    const itemDe = (c: ClinicaSembrada, recetaId: string, descripcion = 'Amoxicilina 250 mg') =>
      new ItemReceta({
        id: randomUUID(),
        clinicaId: c.clinicaId,
        recetaId,
        productoId: null,
        descripcion,
        cantidad: '20.00',
        unidad: 'tableta',
        indicaciones: 'Una cada 12 horas por 10 días',
      });
    /** Una clínica con una atención en borrador y su receta en borrador con un ítem. */
    const clinicaConReceta = async () => {
      const c = await sembrarClinica(admin);
      const atencionId = await sembrarAtencion(admin, c);
      const receta = borradorDe(c, atencionId);
      await transaccion.ejecutar(async (tx) => {
        await recetas.crear(receta, VETERINARIO, tx);
        await items.reemplazar(c.clinicaId, receta.id, [itemDe(c, receta.id)], tx);
      });
      return { c, atencionId, receta };
    };
    const estadoEnBase = async (recetaId: string) =>
      admin.receta.findUniqueOrThrow({ where: { id: recetaId } });

    it('buscar, buscarPorAtencion y los ítems de una clínica no ven la receta de la otra', async () => {
      const a = await clinicaConReceta();
      const b = await clinicaConReceta();
      expect((await recetas.buscar(a.c.clinicaId, a.receta.id))?.id).toBe(a.receta.id);
      expect((await recetas.buscarPorAtencion(a.c.clinicaId, a.atencionId))?.id).toBe(a.receta.id);
      // La clínica B con los ids de A: nada.
      expect(await recetas.buscar(b.c.clinicaId, a.receta.id)).toBeNull();
      expect(await recetas.buscarPorAtencion(b.c.clinicaId, a.atencionId)).toBeNull();
      expect(await items.listarPorReceta(b.c.clinicaId, a.receta.id)).toEqual([]);
      expect(
        (await items.listarPorReceta(a.c.clinicaId, a.receta.id)).map((i) => i.recetaId),
      ).toEqual([a.receta.id]);
      // Y cada clínica ve solo lo suyo.
      expect((await recetas.buscar(b.c.clinicaId, b.receta.id))?.id).toBe(b.receta.id);
      expect(await recetas.buscar(a.c.clinicaId, b.receta.id)).toBeNull();
    });

    it('guardarBorrador con la clínica ajena no cambia nada; con la propia, sí', async () => {
      const a = await clinicaConReceta();
      const b = await sembrarClinica(admin);
      const ajena = new Receta({ ...a.receta, clinicaId: b.clinicaId, observaciones: 'Hackeada' });
      expect(
        await transaccion.ejecutar((tx) => recetas.guardarBorrador(ajena, VETERINARIO, tx)),
      ).toBe(false);
      expect(await estadoEnBase(a.receta.id)).toMatchObject({
        observaciones: 'Con comida',
        version: 1,
      });
      const propia = new Receta({ ...a.receta, observaciones: 'Sin lácteos' });
      expect(
        await transaccion.ejecutar((tx) => recetas.guardarBorrador(propia, VETERINARIO, tx)),
      ).toBe(true);
      expect(await estadoEnBase(a.receta.id)).toMatchObject({
        observaciones: 'Sin lácteos',
        version: 2,
      });
    });

    it('emitir con la clínica ajena no emite; con la propia emite, y dos clínicas pueden tener el mismo código RX-000001', async () => {
      const a = await clinicaConReceta();
      const b = await clinicaConReceta();
      const ahora = new Date('2026-12-02T04:40:00Z');
      const emitidaA = a.receta
        .conItems([itemDe(a.c, a.receta.id)])
        .emitir('RX-000001', ahora, 'America/Bogota', 'TP-12345');
      // La clínica B intenta emitir la receta de A.
      const ajena = new Receta({ ...emitidaA, clinicaId: b.c.clinicaId });
      expect(await transaccion.ejecutar((tx) => recetas.emitir(ajena, VETERINARIO, tx))).toBe(
        false,
      );
      expect(await estadoEnBase(a.receta.id)).toMatchObject({
        estado: 'BORRADOR',
        codigo: null,
        emitidaEn: null,
      });
      // La dueña emite; la otra clínica emite la suya con el MISMO código.
      expect(await transaccion.ejecutar((tx) => recetas.emitir(emitidaA, VETERINARIO, tx))).toBe(
        true,
      );
      const emitidaB = b.receta
        .conItems([itemDe(b.c, b.receta.id)])
        .emitir('RX-000001', ahora, 'America/Bogota', 'TP-12345');
      expect(await transaccion.ejecutar((tx) => recetas.emitir(emitidaB, VETERINARIO, tx))).toBe(
        true,
      );
      expect(await estadoEnBase(a.receta.id)).toMatchObject({
        estado: 'EMITIDA',
        codigo: 'RX-000001',
      });
      expect(await estadoEnBase(b.receta.id)).toMatchObject({
        estado: 'EMITIDA',
        codigo: 'RX-000001',
      });
      // Una receta emitida ya no se vuelve a emitir ni a guardar (FR-004), tampoco por su clínica.
      expect(await transaccion.ejecutar((tx) => recetas.emitir(emitidaA, VETERINARIO, tx))).toBe(
        false,
      );
      expect(
        await transaccion.ejecutar((tx) => recetas.guardarBorrador(emitidaA, VETERINARIO, tx)),
      ).toBe(false);
    });

    it('crear guarda la receta con la clínica indicada en los datos de la receta', async () => {
      const a = await sembrarClinica(admin);
      const b = await sembrarClinica(admin);
      const atencionId = await sembrarAtencion(admin, a);
      const receta = borradorDe(a, atencionId);
      await transaccion.ejecutar((tx) => recetas.crear(receta, VETERINARIO, tx));
      expect(await admin.receta.count({ where: { clinicaId: a.clinicaId } })).toBe(1);
      expect(await admin.receta.count({ where: { clinicaId: b.clinicaId } })).toBe(0);
      expect(await recetas.buscar(b.clinicaId, receta.id)).toBeNull();
    });

    it('eliminarBorrador de la clínica ajena no borra la receta; el de la dueña sí, y una emitida no se borra', async () => {
      const a = await clinicaConReceta();
      const b = await sembrarClinica(admin);
      expect(
        await transaccion.ejecutar((tx) => recetas.eliminarBorrador(b.clinicaId, a.atencionId, tx)),
      ).toBe(false);
      expect(await admin.receta.count({ where: { id: a.receta.id } })).toBe(1);
      expect(
        await transaccion.ejecutar((tx) =>
          recetas.eliminarBorrador(a.c.clinicaId, a.atencionId, tx),
        ),
      ).toBe(true);
      expect(await admin.receta.count({ where: { id: a.receta.id } })).toBe(0);

      const emitida = await clinicaConReceta();
      const hecha = emitida.receta
        .conItems([itemDe(emitida.c, emitida.receta.id)])
        .emitir('RX-000002', new Date('2026-12-02T04:40:00Z'), 'America/Bogota', 'TP-12345');
      await transaccion.ejecutar((tx) => recetas.emitir(hecha, VETERINARIO, tx));
      expect(
        await transaccion.ejecutar((tx) =>
          recetas.eliminarBorrador(emitida.c.clinicaId, emitida.atencionId, tx),
        ),
      ).toBe(false);
      expect(await admin.receta.count({ where: { id: emitida.receta.id } })).toBe(1);
    });

    it('reemplazar los ítems con la clínica ajena falla y no toca los de la dueña; con la propia los reemplaza', async () => {
      const a = await clinicaConReceta();
      const b = await sembrarClinica(admin);
      await expect(
        transaccion.ejecutar((tx) =>
          items.reemplazar(b.clinicaId, a.receta.id, [itemDe(b, a.receta.id, 'Intruso')], tx),
        ),
      ).rejects.toThrow('Falló el acceso a datos de los ítems de la receta');
      expect(
        (await admin.recetaItem.findMany({ where: { recetaId: a.receta.id } })).map(
          (i) => i.descripcion,
        ),
      ).toEqual(['Amoxicilina 250 mg']);

      await transaccion.ejecutar((tx) =>
        items.reemplazar(
          a.c.clinicaId,
          a.receta.id,
          [itemDe(a.c, a.receta.id, 'Meloxicam'), itemDe(a.c, a.receta.id, 'Omeprazol')],
          tx,
        ),
      );
      expect(
        (await items.listarPorReceta(a.c.clinicaId, a.receta.id)).map((i) => i.descripcion),
      ).toEqual(['Meloxicam', 'Omeprazol']);
    });
  },
);
