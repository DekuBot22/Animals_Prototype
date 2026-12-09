// Feature M4-008
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el caso de
// uso de registro con su acceso a datos Prisma, dentro de la transacción del inbox. Comprueba lo que el
// doble en memoria no puede: la PK = recetaId con avisos simultáneos de distinto eventoId, las
// restricciones de la migración (CHECK, FK), el todo o nada y el aislamiento entre clínicas con el
// verificador de `clinicaId`. La parte con RabbitMQ real (ack, reintento, DLQ) la cubre
// `test/integration/mensajeria`; aquí no se usa el broker. Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { RegistrarRecetaPorDispensarService } from '../../../src/application/services/dispensacion/registrar-receta-por-dispensar.service';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { RecetaEnConflictoError } from '../../../src/domain/errors/receta-en-conflicto.error';
import { RecetaNoGuardableError } from '../../../src/domain/errors/receta-no-guardable.error';
import { ItemPorDispensar } from '../../../src/domain/model/dispensacion/receta-dispensar';
import type { RecetaItemPorDispensarRepositoryPort } from '../../../src/domain/ports/out/dispensacion/receta-item-por-dispensar.repository.port';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaRecetaItemPorDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-item-por-dispensar.repository';
import { PrismaRecetaPorDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-por-dispensar.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { codigoProductoDeUuid } from '../../support/codigo-producto-de-uuid';
import { datosDeReceta, itemDeReceta } from '../../support/receta-emitida';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: registrar receta por dispensar (M4-008)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: RegistrarRecetaPorDispensarService;
  let transaccion: TransaccionPrisma;

  async function producto(clinicaId: string, estado = 'ACTIVO') {
    const id = randomUUID();
    await admin.producto.create({
      data: {
        id,
        clinicaId,
        codigo: codigoProductoDeUuid('P', id),
        nombre: 'Amoxicilina 250 mg',
        presentacion: 'Caja',
        categoria: 'MEDICAMENTO',
        unidad: 'TABLETA',
        requiereReceta: true,
        facturableEnAtencion: true,
        manejaLote: true,
        precioBase: '1200',
        categoriaImpuesto: 'EXCLUIDO',
        estado,
        creadoPor: USUARIO,
        actualizadoPor: USUARIO,
      },
    });
    return id;
  }
  const aviso = (items: unknown[], recetaId = randomUUID()) => datosDeReceta({ recetaId, items });
  const item = (productoId: string | null, cambios: Record<string, unknown> = {}) =>
    itemDeReceta({ itemId: randomUUID(), productoId, ...cambios });
  const registrar = (clinicaId: string, datos: unknown) =>
    transaccion.ejecutar((tx) => servicio.registrar(clinicaId, datos, tx));
  const items = (recetaId: string) =>
    admin.recetaItemPorDispensar.findMany({ where: { recetaId }, orderBy: { orden: 'asc' } });
  const crearServicio = (
    repoItems: RecetaItemPorDispensarRepositoryPort = new PrismaRecetaItemPorDispensarRepository(
      app,
    ),
  ) =>
    new RegistrarRecetaPorDispensarService(
      new PrismaProductoRepository(app),
      new PrismaRecetaPorDispensarRepository(app),
      repoItems,
      { ahora: () => new Date() },
      { nuevoId: () => randomUUID() },
    );

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    transaccion = new TransaccionPrisma(app as never);
    servicio = crearServicio();
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('Escenario «Receta»: con amoxicilina del catálogo queda PENDIENTE con su ítem dispensable y todo pendiente', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica);
    const datos = aviso([item(p)]);
    await registrar(clinica, datos);
    const receta = await admin.recetaPorDispensar.findUniqueOrThrow({
      where: { id: datos.recetaId as string },
    });
    expect(receta).toMatchObject({
      clinicaId: clinica,
      codigo: 'RX-000045',
      estado: 'PENDIENTE',
      tutorNombre: 'Ana Pérez',
    });
    expect(receta.venceEn.toISOString().slice(0, 10)).toBe('2026-12-31');
    const [fila] = await items(datos.recetaId as string);
    expect(fila).toMatchObject({ productoId: p, seCompraAfuera: false, orden: 1 });
    expect(fila.cantidadPrescrita.toFixed(2)).toBe('14.00');
    expect(fila.cantidadDispensada.toFixed(2)).toBe('0.00');
    expect(fila.cantidadPendiente.toFixed(2)).toBe('14.00');
  });

  it('Escenario «Medicamento externo»: sin productoId o con uno que no está en el catálogo queda «se compra afuera»', async () => {
    const clinica = randomUUID();
    const datos = aviso([item(null), item(randomUUID())]);
    await registrar(clinica, datos);
    const filas = await items(datos.recetaId as string);
    expect(filas.map((f) => [f.productoId, f.seCompraAfuera])).toEqual([
      [null, true],
      [null, true],
    ]);
  });

  it('decisión 3: un producto archivado queda dispensable', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ARCHIVADO');
    const datos = aviso([item(p)]);
    await registrar(clinica, datos);
    expect((await items(datos.recetaId as string))[0]).toMatchObject({
      productoId: p,
      seCompraAfuera: false,
    });
  });

  it('Escenario «Reenvío» (decisión 1): el mismo recetaId con otro eventoId no duplica la receta ni los ítems', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica);
    const datos = aviso([item(p), item(null)]);
    const primero = await registrar(clinica, datos);
    const segundo = await registrar(clinica, datos);
    expect(primero.yaRegistrada).toBe(false);
    expect(segundo.yaRegistrada).toBe(true);
    expect(await admin.recetaPorDispensar.count({ where: { id: datos.recetaId as string } })).toBe(
      1,
    );
    expect(await items(datos.recetaId as string)).toHaveLength(2);
  });

  it('avisos simultáneos de la misma receta: la PK deja pasar a uno y el otro se trata como reenvío (sin error, sin duplicar)', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica);
    const datos = aviso([item(p), item(null)]);
    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => registrar(clinica, datos)),
    );
    expect(resultados.filter((r) => !r.yaRegistrada)).toHaveLength(1);
    expect(await admin.recetaPorDispensar.count({ where: { id: datos.recetaId as string } })).toBe(
      1,
    );
    expect(await items(datos.recetaId as string)).toHaveLength(2);
  });

  it('el mismo recetaId de otra clínica: RECETA_EN_CONFLICTO y nada se mezcla', async () => {
    const duena = randomUUID();
    const otra = randomUUID();
    const datos = aviso([item(null)]);
    await registrar(duena, datos);
    await expect(registrar(otra, { ...datos, items: [item(null)] })).rejects.toBeInstanceOf(
      RecetaEnConflictoError,
    );
    const receta = await admin.recetaPorDispensar.findUniqueOrThrow({
      where: { id: datos.recetaId as string },
    });
    expect(receta.clinicaId).toBe(duena);
    expect(await items(datos.recetaId as string)).toHaveLength(1);
  });

  it('todo o nada: si falla el segundo ítem, se revierten la receta y el primero', async () => {
    const clinica = randomUUID();
    const recetaId = randomUUID();
    const nueva = aviso([item(null), item(null)], recetaId);
    const repo = new PrismaRecetaItemPorDispensarRepository(app);
    const agregar = jest.spyOn(repo, 'agregar');
    const servicioConFallo = crearServicio({
      async agregar([primero, segundo], tx) {
        await repo.agregar([primero], tx);
        // Un producto inexistente hace que PostgreSQL rechace el segundo ítem por su clave foránea.
        const invalido = new ItemPorDispensar({ ...segundo, productoId: randomUUID() });
        await repo.agregar([invalido], tx);
      },
    });

    await expect(
      transaccion.ejecutar((tx) => servicioConFallo.registrar(clinica, nueva, tx)),
    ).rejects.toBeInstanceOf(RecetaNoGuardableError);
    expect(agregar).toHaveBeenCalledTimes(2);
    expect(await admin.recetaPorDispensar.count({ where: { id: recetaId } })).toBe(0);
    expect(await items(recetaId)).toHaveLength(0);
  });

  it('aviso inválido: DATOS_INVALIDOS y no se guarda nada', async () => {
    const clinica = randomUUID();
    const datos = aviso([item(null, { cantidad: '0' })]);
    await expect(registrar(clinica, datos)).rejects.toBeInstanceOf(DatosInvalidosError);
    expect(await admin.recetaPorDispensar.count({ where: { id: datos.recetaId as string } })).toBe(
      0,
    );
  });

  it('auditoría 1a: el mismo itemId en dos recetas se guarda en las dos (PK propia, único por clínica+receta+itemId)', async () => {
    const clinica = randomUUID();
    const compartido = randomUUID();
    const a = aviso([item(null, { itemId: compartido })]);
    const b = aviso([item(null, { itemId: compartido })]);
    await registrar(clinica, a);
    await registrar(clinica, b);
    const [fa] = await items(a.recetaId as string);
    const [fb] = await items(b.recetaId as string);
    expect(fa.itemId).toBe(compartido);
    expect(fb.itemId).toBe(compartido);
    expect(fa.id).not.toBe(fb.id);
  });

  it('auditoría 1b: una violación permanente de la base (clave foránea, única) sale como RecetaNoGuardableError, no como falla transitoria', async () => {
    const clinica = randomUUID();
    const datos = aviso([item(null)]);
    await registrar(clinica, datos);
    const recetaId = datos.recetaId as string;
    const [existente] = await items(recetaId);
    const base = {
      clinicaId: clinica,
      recetaId,
      descripcion: 'X',
      unidad: 'U',
      indicaciones: 'Y',
      cantidadPrescrita: '1',
    };
    const repo = new PrismaRecetaItemPorDispensarRepository(app);
    // P2003: productoId que no existe en `producto`.
    const conProductoInexistente = new ItemPorDispensar({
      ...base,
      id: randomUUID(),
      itemId: randomUUID(),
      orden: 5,
      productoId: randomUUID(),
    });
    await expect(
      transaccion.ejecutar((tx) => repo.agregar([conProductoInexistente], tx)),
    ).rejects.toBeInstanceOf(RecetaNoGuardableError);
    // P2002: mismo (clínica, receta, itemId).
    const repetido = new ItemPorDispensar({
      ...base,
      id: randomUUID(),
      itemId: existente.itemId,
      orden: 6,
      productoId: null,
    });
    await expect(transaccion.ejecutar((tx) => repo.agregar([repetido], tx))).rejects.toBeInstanceOf(
      RecetaNoGuardableError,
    );
  });

  it('migración: los CHECK impiden un estado desconocido, dispensado de más y «se compra afuera» incoherente', async () => {
    const clinica = randomUUID();
    const datos = aviso([item(null)]);
    await registrar(clinica, datos);
    const recetaId = datos.recetaId as string;
    await expect(
      admin.recetaPorDispensar.update({ where: { id: recetaId }, data: { estado: 'OTRO' } }),
    ).rejects.toThrow();
    const [fila] = await items(recetaId);
    await expect(
      admin.recetaItemPorDispensar.update({
        where: { id: fila.id },
        data: { cantidadDispensada: '15', cantidadPendiente: '-1' },
      }),
    ).rejects.toThrow();
    await expect(
      admin.recetaItemPorDispensar.update({
        where: { id: fila.id },
        data: { seCompraAfuera: false },
      }),
    ).rejects.toThrow();
  });

  it('migración: la pendiente debe cuadrar con prescrita menos dispensada (M4-009 actualiza ambas juntas)', async () => {
    const clinica = randomUUID();
    const datos = aviso([item(null)]);
    await registrar(clinica, datos);
    const [fila] = await items(datos.recetaId as string);
    await expect(
      admin.recetaItemPorDispensar.update({
        where: { id: fila.id },
        data: { cantidadDispensada: '4' },
      }),
    ).rejects.toThrow();
    await admin.recetaItemPorDispensar.update({
      where: { id: fila.id },
      data: { cantidadDispensada: '4', cantidadPendiente: '10' },
    });
  });

  it('caso límite: se encuentra desde cualquier sede de la clínica (no hay sede de dispensación; la de emisión es un dato)', async () => {
    const clinica = randomUUID();
    const datos = aviso([item(null)]);
    await registrar(clinica, datos);
    const receta = await new PrismaRecetaPorDispensarRepository(app).existe(
      clinica,
      datos.recetaId as string,
    );
    expect(receta).toBe(true);
    const columnas = Object.keys(
      await admin.recetaPorDispensar.findUniqueOrThrow({ where: { id: datos.recetaId as string } }),
    );
    expect(columnas).toContain('sedeEmisionId');
    expect(columnas).not.toContain('sedeId');
  });

  it('aislamiento por clínica: una clínica no ve la receta de otra (existe = false)', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const datos = aviso([item(null)]);
    await registrar(a, datos);
    const repo = new PrismaRecetaPorDispensarRepository(app);
    expect(await repo.existe(a, datos.recetaId as string)).toBe(true);
    expect(await repo.existe(b, datos.recetaId as string)).toBe(false);
  });
});
