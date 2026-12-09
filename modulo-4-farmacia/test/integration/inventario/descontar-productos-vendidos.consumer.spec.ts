// Feature M4-010
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el caso
// de uso de descuento por venta con su acceso a datos Prisma, dentro de la transacción del inbox.
// Comprueba lo que el doble en memoria no puede: el candado de fila con avisos simultáneos (el reparto
// FEFO sobre saldos bloqueados), la clave única `uq_movimiento_origen_linea` con varios lotes por línea,
// el todo o nada, el lote técnico y el aislamiento entre clínicas con el verificador de `clinicaId`. La
// parte con RabbitMQ real (ack, reintento, DLQ) la cubre `test/integration/mensajeria`. Se omite sin
// TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { DescontarProductosVendidosService } from '../../../src/application/services/inventario/descontar-productos-vendidos.service';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaAjusteInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-ajuste-inventario.repository';
import { PrismaLoteRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaMovimientoVentaRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-venta.repository';
import { PrismaSalidaAtencionRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-salida-atencion.repository';
import { PrismaSalidaVentaRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-salida-venta.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { codigoProductoDeUuid } from '../../support/codigo-producto-de-uuid';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const OTRA_SEDE = 'b2222222-2222-4222-8222-222222222222';
const AHORA = new Date('2026-12-04T15:30:00.000Z');
const ZONA = 'America/Bogota';

describeConBaseDeDatos('PostgreSQL: descontar productos vendidos (M4-010)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: DescontarProductosVendidosService;
  let transaccion: TransaccionPrisma;

  async function producto(clinicaId: string, categoria: string, manejaLote: boolean) {
    const id = randomUUID();
    await admin.producto.create({
      data: {
        id,
        clinicaId,
        codigo: codigoProductoDeUuid('P', id),
        nombre: 'Producto',
        presentacion: 'Bolsa',
        categoria,
        unidad: 'BOLSA',
        requiereReceta: false,
        facturableEnAtencion: false,
        manejaLote,
        precioBase: '1000',
        categoriaImpuesto: 'EXCLUIDO',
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
    vence: string | null = '2027-09-30',
    sedeId = SEDE,
  ) {
    const id = randomUUID();
    await admin.lote.create({
      data: {
        id,
        clinicaId,
        sedeId,
        productoId,
        codigoLote: vence === null ? 'SIN-LOTE' : `L-${id.slice(0, 8)}`,
        fechaVencimiento: vence === null ? null : new Date(vence),
        cantidadDisponible: cantidad,
        esTecnico: vence === null,
        creadoEn: AHORA,
      },
    });
    return id;
  }
  const item = (productoId: string, cantidad = '2', lineaId = randomUUID()) => ({
    lineaId,
    productoId,
    cantidad,
    unidad: 'BOLSA',
  });
  const venta = (items: unknown[], ventaId = randomUUID()) => ({
    ventaId,
    sedeId: SEDE,
    registradaEn: '2026-12-04T10:20:00-05:00',
    items,
  });
  const descontar = (clinicaId: string, datos: unknown) =>
    transaccion.ejecutar((tx) => servicio.descontar(clinicaId, ZONA, datos, tx));
  const saldo = async (loteId: string) =>
    (await admin.lote.findUniqueOrThrow({ where: { id: loteId } })).cantidadDisponible.toFixed(2);
  const tecnicoDe = (clinicaId: string, productoId: string) =>
    admin.lote.findFirst({ where: { clinicaId, productoId, esTecnico: true } });

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    transaccion = new TransaccionPrisma(app as never);
    servicio = new DescontarProductosVendidosService(
      new PrismaProductoRepository(app),
      new PrismaSalidaVentaRepository(app),
      new PrismaSalidaAtencionRepository(app),
      new PrismaAjusteInventarioRepository(app),
      new PrismaMovimientoVentaRepository(app),
      new PrismaLoteRepository(app),
      { nuevoId: () => randomUUID() },
      { ahora: () => new Date() },
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('Escenario «Descuento»: el lote de 10 queda en 8 y el kardex guarda la SALIDA_VENTA con el saldo', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const l = await lote(clinica, p, '10.00');
    await descontar(clinica, venta([item(p)]));
    expect(await saldo(l)).toBe('8.00');
    const m = await admin.movimientoInventario.findMany({ where: { clinicaId: clinica } });
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({
      tipo: 'SALIDA_VENTA',
      origenTipo: 'VENTA_MOSTRADOR',
      registradoPor: null,
    });
    expect(m[0].cantidad.toFixed(2)).toBe('-2.00');
    expect(m[0].saldoLote.toFixed(2)).toBe('8.00');
  });

  it('Escenario «Varios lotes»: una línea sale de dos lotes (FEFO) y la clave única admite dos movimientos con la misma línea', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const segundo = await lote(clinica, p, '5.00', '2027-06-30');
    const primero = await lote(clinica, p, '1.00', '2027-01-31');
    const lineaId = randomUUID();
    await descontar(clinica, venta([item(p, '3', lineaId)]));
    expect(await saldo(primero)).toBe('0.00');
    expect(await saldo(segundo)).toBe('3.00');
    expect(
      await admin.movimientoInventario.count({
        where: { clinicaId: clinica, origenTipo: 'VENTA_MOSTRADOR', origenLineaId: lineaId },
      }),
    ).toBe(2);
  });

  it('Escenario «No alcanza»: sale 1 del lote y 2 del técnico, que se crea y queda en -2', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const l = await lote(clinica, p, '1.00');
    const r = await descontar(clinica, venta([item(p, '3')]));
    expect(await saldo(l)).toBe('0.00');
    const tecnico = await tecnicoDe(clinica, p);
    expect(tecnico).not.toBeNull();
    expect(await saldo(tecnico!.id)).toBe('-2.00');
    expect(r.lotesNegativos).toEqual([tecnico!.id]);
  });

  it('Escenario «Solo vencidos»: el lote vencido no se toca y todo sale del técnico', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const vencido = await lote(clinica, p, '9.00', '2026-12-03');
    await descontar(clinica, venta([item(p, '2')]));
    expect(await saldo(vencido)).toBe('9.00');
    expect(await saldo((await tecnicoDe(clinica, p))!.id)).toBe('-2.00');
  });

  it('el día del vencimiento todavía cuenta (el lote que vence hoy se descuenta)', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const hoy = await lote(clinica, p, '5.00', '2026-12-04');
    await descontar(clinica, venta([item(p, '2')]));
    expect(await saldo(hoy)).toBe('3.00');
  });

  it('producto sin manejo de lote: todo sale del técnico; si no existe lo crea, y dos avisos simultáneos crean uno solo', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'INSUMO', false);
    await Promise.all([
      descontar(clinica, venta([item(p, '2')])),
      descontar(clinica, venta([item(p, '3')])),
    ]);
    const tecnicos = await admin.lote.findMany({ where: { clinicaId: clinica, productoId: p } });
    expect(tecnicos).toHaveLength(1);
    expect(await saldo(tecnicos[0].id)).toBe('-5.00');
  });

  it('dos ventas simultáneas del mismo lote reparten sobre el saldo bloqueado: lote 5, ventas de 3 y 3 → el lote queda en 0 y el técnico en -1', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const l = await lote(clinica, p, '5.00');
    await Promise.all([
      descontar(clinica, venta([item(p, '3')])),
      descontar(clinica, venta([item(p, '3')])),
    ]);
    expect(await saldo(l)).toBe('0.00');
    expect(await saldo((await tecnicoDe(clinica, p))!.id)).toBe('-1.00');
  });

  it('avisos simultáneos con los mismos lotes en distinto orden de líneas no se interbloquean', async () => {
    const clinica = randomUUID();
    const a = await producto(clinica, 'ALIMENTO', true);
    const b = await producto(clinica, 'ALIMENTO', true);
    const la = await lote(clinica, a, '50.00');
    const lb = await lote(clinica, b, '50.00');
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        descontar(
          clinica,
          venta(i % 2 === 0 ? [item(a, '1'), item(b, '1')] : [item(b, '1'), item(a, '1')]),
        ),
      ),
    );
    expect(await saldo(la)).toBe('44.00');
    expect(await saldo(lb)).toBe('44.00');
  });

  it('Escenario «Reenvío»: la misma venta dos veces, también simultánea, descuenta una sola vez', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const l = await lote(clinica, p, '10.00');
    const datos = venta([item(p)]);
    await descontar(clinica, datos);
    await descontar(clinica, datos);
    expect(await saldo(l)).toBe('8.00');
    const nueva = venta([item(p)]);
    const r = await Promise.allSettled([descontar(clinica, nueva), descontar(clinica, nueva)]);
    // Con las dos revisiones y `uq_movimiento_origen_linea`, el segundo ve la línea o falla: nunca dos salidas.
    expect(r.filter((x) => x.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
    expect(await saldo(l)).toBe('6.00');
    expect(await admin.movimientoInventario.count({ where: { loteId: l } })).toBe(2);
  });

  it('un producto de otra clínica es desconocido: no se toca nada y no queda nada del aviso (todo o nada)', async () => {
    const clinica = randomUUID();
    const otra = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const pOtra = await producto(otra, 'ALIMENTO', true);
    const bueno = await lote(clinica, p, '10.00');
    const ajeno = await lote(otra, pOtra, '10.00');
    await expect(descontar(clinica, venta([item(p), item(pOtra)]))).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    expect(await saldo(bueno)).toBe('10.00');
    expect(await saldo(ajeno)).toBe('10.00');
    expect(
      await admin.movimientoInventario.count({ where: { clinicaId: { in: [clinica, otra] } } }),
    ).toBe(0);
  });

  it('un lote de otra sede de la misma clínica no se toca', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const deOtraSede = await lote(clinica, p, '10.00', '2027-01-31', OTRA_SEDE);
    await descontar(clinica, venta([item(p, '2')]));
    expect(await saldo(deOtraSede)).toBe('10.00');
  });

  it('producto archivado: se descuenta igual (BR-001)', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'ALIMENTO', true);
    const l = await lote(clinica, p, '10.00');
    await admin.producto.update({ where: { id: p }, data: { estado: 'ARCHIVADO' } });
    await descontar(clinica, venta([item(p)]));
    expect(await saldo(l)).toBe('8.00');
  });
});
