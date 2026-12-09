// Feature M4-009
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el caso de
// uso «Dispensar receta» con todo su acceso a datos Prisma y el outbox real. Comprueba lo que el doble en
// memoria no puede: el candado `FOR UPDATE` de la receta con dos entregas a la vez, el todo o nada (la
// dispensación, el kardex, el saldo del lote, el estado de la receta y el aviso del outbox en una sola
// transacción), el lote técnico de los productos sin lote, las restricciones y los disparadores de la
// migración y el aislamiento entre clínicas. Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { DispensarRecetaService } from '../../../src/application/services/dispensacion/dispensar-receta.service';
import { RegistrarRecetaPorDispensarService } from '../../../src/application/services/dispensacion/registrar-receta-por-dispensar.service';
import { CantidadExcedePendienteError } from '../../../src/domain/errors/cantidad-excede-pendiente.error';
import { RecetaCompletaError } from '../../../src/domain/errors/receta-completa.error';
import { RecetaNoEncontradaError } from '../../../src/domain/errors/receta-no-encontrada.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { construirSobre } from '../../../src/domain/model/shared/sobre-evento';
import { DispensacionEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/dispensacion-eventos.outbox';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaDispensacionItemRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-dispensacion-item.repository';
import { PrismaDispensacionRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-dispensacion.repository';
import { PrismaRecetaItemPorDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-item-por-dispensar.repository';
import { PrismaRecetaParaDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-para-dispensar.repository';
import { PrismaRecetaPorDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-por-dispensar.repository';
import { PrismaAjusteInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-ajuste-inventario.repository';
import { PrismaLoteRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaLotesDeSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lotes-de-sede.repository';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { PrismaSalidaAtencionRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-salida-atencion.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { codigoProductoDeUuid } from '../../support/codigo-producto-de-uuid';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { datosDeReceta, itemDeReceta } from '../../support/receta-emitida';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b01';

describeConBaseDeDatos('PostgreSQL: dispensar receta (M4-009)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: DispensarRecetaService;
  let registro: RegistrarRecetaPorDispensarService;
  let transaccion: TransaccionPrisma;
  let outboxFallaAlEscribir = false;
  let clinicaActual = '';
  let fijarClinicaDelAviso: (c: string) => void = () => undefined;

  const actor = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Ana',
    roles: ['AUX_FARMACIA'],
    sedes: [SEDE],
    zonaHoraria: 'America/Bogota',
  });

  async function producto(clinicaId: string, manejaLote = true) {
    const id = randomUUID();
    await admin.producto.create({
      data: {
        id,
        clinicaId,
        codigo: codigoProductoDeUuid('P', id),
        nombre: manejaLote ? 'Amoxicilina 250 mg' : 'Gasas',
        presentacion: 'Caja',
        categoria: manejaLote ? 'MEDICAMENTO' : 'INSUMO',
        unidad: manejaLote ? 'TABLETA' : 'UNIDAD',
        requiereReceta: manejaLote,
        facturableEnAtencion: true,
        manejaLote,
        precioBase: '1200',
        categoriaImpuesto: 'EXCLUIDO',
        estado: 'ACTIVO',
        creadoPor: USUARIO,
        actualizadoPor: USUARIO,
      },
    });
    return id;
  }
  async function lote(
    clinicaId: string,
    productoId: string,
    cantidad: string,
    vence = '2099-12-31',
  ) {
    const id = randomUUID();
    await admin.lote.create({
      data: {
        id,
        clinicaId,
        sedeId: SEDE,
        productoId,
        codigoLote: `L-${id.slice(0, 6)}`,
        fechaVencimiento: new Date(`${vence}T00:00:00.000Z`),
        cantidadDisponible: cantidad,
      },
    });
    return id;
  }
  async function receta(
    clinicaId: string,
    items: Array<{ productoId: string | null; cantidad: string }>,
  ) {
    const recetaId = randomUUID();
    const itemIds = items.map(() => randomUUID());
    await transaccion.ejecutar((tx) =>
      registro.registrar(
        clinicaId,
        datosDeReceta({
          recetaId,
          venceEn: '2099-12-31',
          items: items.map((i, n) =>
            itemDeReceta({ itemId: itemIds[n], productoId: i.productoId, cantidad: i.cantidad }),
          ),
        }),
        tx,
      ),
    );
    return { recetaId, itemIds };
  }
  const saldo = async (loteId: string) =>
    (await admin.lote.findUniqueOrThrow({ where: { id: loteId } })).cantidadDisponible.toFixed(2);
  const avisos = (clinicaId: string) =>
    admin.outboxEvento.findMany({
      where: {
        tipoEvento: 'PRODUCTOS_DISPENSADOS',
        sobre: { path: ['clinicaId'], equals: clinicaId },
      },
    });

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    transaccion = new TransaccionPrisma(app as never);
    const outbox = new OutboxRepository(MODULO);
    const outboxConFalla = {
      ...outbox,
      agregar: (
        sobre: Parameters<OutboxRepository['agregar']>[0],
        tx: Parameters<OutboxRepository['agregar']>[1],
      ) => {
        if (outboxFallaAlEscribir) throw new Error('outbox caído');
        return outbox.agregar(sobre, tx);
      },
    };
    // La fábrica real necesita el contexto de la petición: aquí se arma el sobre con la clínica del evento.
    const fabrica = {
      crear: (tipoEvento: string, datos: unknown, o: { ocurridoEn?: Date } = {}) =>
        construirSobre({
          tipoEvento,
          moduloOrigen: MODULO.codigoOrigen,
          clinicaId: clinicaActual,
          zonaHoraria: 'America/Bogota',
          correlacionId: randomUUID(),
          ocurridoEn: o.ocurridoEn,
          datos,
        }),
    };
    const eventos = new DispensacionEventosOutbox(fabrica as never, outboxConFalla as never);
    const productos = new PrismaProductoRepository(app);
    servicio = new DispensarRecetaService(
      new PrismaRecetaParaDispensarRepository(app),
      productos,
      new PrismaDispensacionRepository(app),
      new PrismaDispensacionItemRepository(app),
      new PrismaAjusteInventarioRepository(app),
      new PrismaMovimientoInventarioRepository(app),
      new PrismaLoteRepository(app),
      new PrismaSalidaAtencionRepository(app),
      new PrismaLotesDeSedeRepository(app),
      eventos,
      { nuevoId: () => randomUUID() },
      { ahora: () => new Date() },
      transaccion,
    );
    registro = new RegistrarRecetaPorDispensarService(
      productos,
      new PrismaRecetaPorDispensarRepository(app),
      new PrismaRecetaItemPorDispensarRepository(app),
      { ahora: () => new Date() },
      { nuevoId: () => randomUUID() },
    );
    fijarClinicaDelAviso = (c) => {
      clinicaActual = c;
    };
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  const dispensar = (clinicaId: string, recetaId: string, items: unknown[]) => {
    fijarClinicaDelAviso(clinicaId);
    return servicio.dispensar(actor(clinicaId), SEDE, recetaId, { items });
  };

  it('Escenario «Dispensar»: guarda la dispensación, la línea, el kardex, el saldo, el estado y el aviso juntos', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica);
    const l = await lote(clinica, p, '20');
    const { recetaId, itemIds } = await receta(clinica, [{ productoId: p, cantidad: '14' }]);
    const r = await dispensar(clinica, recetaId, [
      { itemId: itemIds[0], loteId: l, cantidad: '14' },
    ]);
    expect(r.estadoReceta).toBe('DISPENSADA');
    expect(await saldo(l)).toBe('6.00');
    const fila = await admin.recetaPorDispensar.findUniqueOrThrow({
      where: { id: recetaId },
      include: { items: true },
    });
    expect(fila.estado).toBe('DISPENSADA');
    expect(fila.items[0].cantidadPendiente.toFixed(2)).toBe('0.00');
    const lineas = await admin.dispensacionItem.findMany({
      where: { dispensacionId: r.dispensacionId },
    });
    expect(lineas).toHaveLength(1);
    expect(lineas[0].precioBase.toFixed(2)).toBe('1200.00');
    const kardex = await admin.movimientoInventario.findMany({
      where: { origenId: r.dispensacionId },
    });
    expect(kardex).toHaveLength(1);
    expect(kardex[0]).toMatchObject({
      tipo: 'SALIDA_DISPENSACION',
      origenTipo: 'DISPENSACION',
      origenLineaId: lineas[0].id,
    });
    expect(await avisos(clinica)).toHaveLength(1);
  });

  it('dos entregas a la vez de lo mismo: el candado de la receta deja pasar una y la otra ve lo pendiente', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica);
    const l = await lote(clinica, p, '100');
    const { recetaId, itemIds } = await receta(clinica, [{ productoId: p, cantidad: '14' }]);
    const pedido = [{ itemId: itemIds[0], loteId: l, cantidad: '14' }];
    const resultados = await Promise.allSettled([
      dispensar(clinica, recetaId, pedido),
      dispensar(clinica, recetaId, pedido),
    ]);
    expect(resultados.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const rechazo = resultados.find((x) => x.status === 'rejected') as PromiseRejectedResult;
    expect(
      [RecetaCompletaError, CantidadExcedePendienteError].some((E) => rechazo.reason instanceof E),
    ).toBe(true);
    expect(await saldo(l)).toBe('86.00');
    expect(await avisos(clinica)).toHaveLength(1);
  });

  it('producto sin lote: sale del lote técnico de la sede (se crea) y el aviso lleva loteId y codigoLote en null', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, false);
    const { recetaId, itemIds } = await receta(clinica, [{ productoId: p, cantidad: '3' }]);
    const r = await dispensar(clinica, recetaId, [{ itemId: itemIds[0], cantidad: '3' }]);
    const tecnico = await admin.lote.findFirstOrThrow({
      where: { clinicaId: clinica, productoId: p, esTecnico: true },
    });
    expect(tecnico.codigoLote).toBe('SIN-LOTE');
    expect(tecnico.cantidadDisponible.toFixed(2)).toBe('-3.00');
    expect(r.advertencias).toHaveLength(1);
    const [aviso] = await avisos(clinica);
    const item = (aviso.sobre as { datos: { items: Array<Record<string, unknown>> } }).datos
      .items[0];
    expect(item.loteId).toBeNull();
    expect(item.codigoLote).toBeNull();
  });

  it('NFR-001: si el outbox falla, no queda nada (ni dispensación, ni kardex, ni descuento, ni estado)', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica);
    const l = await lote(clinica, p, '20');
    const { recetaId, itemIds } = await receta(clinica, [{ productoId: p, cantidad: '14' }]);
    outboxFallaAlEscribir = true;
    try {
      await expect(
        dispensar(clinica, recetaId, [{ itemId: itemIds[0], loteId: l, cantidad: '14' }]),
      ).rejects.toThrow();
    } finally {
      outboxFallaAlEscribir = false;
    }
    expect(await saldo(l)).toBe('20.00');
    expect(await admin.dispensacion.count({ where: { recetaId } })).toBe(0);
    expect(await admin.movimientoInventario.count({ where: { clinicaId: clinica } })).toBe(0);
    expect(
      (await admin.recetaPorDispensar.findUniqueOrThrow({ where: { id: recetaId } })).estado,
    ).toBe('PENDIENTE');
    expect(await avisos(clinica)).toHaveLength(0);
  });

  it('aislamiento: otra clínica no ve ni dispensa la receta ni usa su lote', async () => {
    const clinica = randomUUID();
    const otra = randomUUID();
    const p = await producto(clinica);
    const l = await lote(clinica, p, '20');
    const { recetaId, itemIds } = await receta(clinica, [{ productoId: p, cantidad: '14' }]);
    await expect(
      dispensar(otra, recetaId, [{ itemId: itemIds[0], loteId: l, cantidad: '1' }]),
    ).rejects.toBeInstanceOf(RecetaNoEncontradaError);
    expect(await saldo(l)).toBe('20.00');
    expect((await servicio.listar(actor(otra), {})).total).toBe(0);
  });

  it('la migración: una dispensación y sus líneas no se editan ni se borran; las CHECK rechazan cantidades <= 0', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica);
    const l = await lote(clinica, p, '20');
    const { recetaId, itemIds } = await receta(clinica, [{ productoId: p, cantidad: '14' }]);
    const r = await dispensar(clinica, recetaId, [
      { itemId: itemIds[0], loteId: l, cantidad: '5' },
    ]);
    await expect(
      admin.dispensacion.update({
        where: { id: r.dispensacionId },
        data: { sedeId: randomUUID() },
      }),
    ).rejects.toThrow();
    await expect(admin.dispensacion.delete({ where: { id: r.dispensacionId } })).rejects.toThrow();
    const linea = await admin.dispensacionItem.findFirstOrThrow({
      where: { dispensacionId: r.dispensacionId },
    });
    await expect(
      admin.dispensacionItem.update({ where: { id: linea.id }, data: { cantidad: '9' } }),
    ).rejects.toThrow();
    await expect(admin.dispensacionItem.delete({ where: { id: linea.id } })).rejects.toThrow();
    await expect(
      admin.dispensacionItem.create({
        data: { ...linea, id: randomUUID(), cantidad: '0' },
      }),
    ).rejects.toThrow();
  });
});
