// Feature M4-007
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de descuento con su acceso a datos Prisma, dentro de la transacción del inbox. Comprueba
// lo que el doble en memoria no puede: el candado de fila con avisos simultáneos del mismo lote, la
// clave única `uq_movimiento_origen_linea`, el todo o nada, el lote técnico y el aislamiento entre
// clínicas con el verificador de `clinicaId`. La parte con RabbitMQ real (ack, reintento, DLQ) la cubre
// `test/integration/mensajeria`; aquí no se usa el broker. Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { DescontarInsumosAplicadosService } from '../../../src/application/services/inventario/descontar-insumos-aplicados.service';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaAjusteInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-ajuste-inventario.repository';
import { PrismaLoteRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { PrismaSalidaAtencionRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-salida-atencion.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { codigoProductoDeUuid } from '../../support/codigo-producto-de-uuid';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

describeConBaseDeDatos('PostgreSQL: descontar insumos aplicados (M4-007)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: DescontarInsumosAplicadosService;
  let transaccion: TransaccionPrisma;

  async function producto(clinicaId: string, categoria: string, manejaLote: boolean) {
    const id = randomUUID();
    await admin.producto.create({
      data: {
        id,
        clinicaId,
        codigo: codigoProductoDeUuid('P', id),
        nombre: 'Producto',
        presentacion: 'Caja',
        categoria,
        unidad: 'UNIDAD',
        requiereReceta: false,
        facturableEnAtencion: true,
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
    tecnico = false,
    sedeId = SEDE,
  ) {
    const id = randomUUID();
    await admin.lote.create({
      data: {
        id,
        clinicaId,
        sedeId,
        productoId,
        codigoLote: tecnico ? 'SIN-LOTE' : `L-${id.slice(0, 8)}`,
        fechaVencimiento: tecnico ? null : new Date('2027-09-30'),
        cantidadDisponible: cantidad,
        esTecnico: tecnico,
        creadoEn: AHORA,
      },
    });
    return id;
  }
  const insumo = (productoId: string, loteId: string | null, cantidad = '1') => ({
    lineaId: randomUUID(),
    productoId,
    loteId,
    codigoLote: loteId === null ? null : 'X',
    cantidad,
  });
  const atencion = (insumos: unknown[]) => ({
    atencionId: randomUUID(),
    sedeId: SEDE,
    finalizadaEn: '2026-12-04T10:20:00-05:00',
    insumos,
  });
  const descontar = (clinicaId: string, datos: unknown) =>
    transaccion.ejecutar((tx) => servicio.descontar(clinicaId, datos, tx));
  const saldo = async (loteId: string) =>
    (await admin.lote.findUniqueOrThrow({ where: { id: loteId } })).cantidadDisponible.toFixed(2);

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    transaccion = new TransaccionPrisma(app as never);
    servicio = new DescontarInsumosAplicadosService(
      new PrismaProductoRepository(app),
      new PrismaSalidaAtencionRepository(app),
      new PrismaAjusteInventarioRepository(app),
      new PrismaMovimientoInventarioRepository(app),
      new PrismaLoteRepository(app),
      { nuevoId: () => randomUUID() },
      { ahora: () => new Date() },
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('Escenario «Descuento»: el lote de 10 queda en 9 y el kardex guarda la SALIDA_ATENCION con el saldo', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'MEDICAMENTO', true);
    const l = await lote(clinica, p, '10.00');
    await descontar(clinica, atencion([insumo(p, l)]));
    expect(await saldo(l)).toBe('9.00');
    const m = await admin.movimientoInventario.findMany({ where: { clinicaId: clinica } });
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({
      tipo: 'SALIDA_ATENCION',
      origenTipo: 'ATENCION',
      registradoPor: null,
    });
    expect(m[0].cantidad.toFixed(2)).toBe('-1.00');
    expect(m[0].saldoLote.toFixed(2)).toBe('9.00');
  });

  it('Escenario «Sin existencia»: el lote en 0 queda en -1 y el movimiento se registra (no hay CHECK de existencia mínima)', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'MEDICAMENTO', true);
    const l = await lote(clinica, p, '0.00');
    await descontar(clinica, atencion([insumo(p, l)]));
    expect(await saldo(l)).toBe('-1.00');
  });

  it('producto sin lote: descuenta del lote técnico SIN-LOTE de la sede', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'INSUMO', false);
    const tecnico = await lote(clinica, p, '20.00', true);
    await descontar(clinica, atencion([insumo(p, null, '3')]));
    expect(await saldo(tecnico)).toBe('17.00');
  });

  it('producto sin lote sin lote técnico en la sede: lo crea y queda negativo; dos avisos simultáneos no fallan y crean uno solo', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'INSUMO', false);
    await Promise.all([
      descontar(clinica, atencion([insumo(p, null, '2')])),
      descontar(clinica, atencion([insumo(p, null, '3')])),
    ]);
    const tecnicos = await admin.lote.findMany({ where: { clinicaId: clinica, productoId: p } });
    expect(tecnicos).toHaveLength(1);
    expect(await saldo(tecnicos[0].id)).toBe('-5.00');
  });

  it('Escenario «Reenvío»: el mismo aviso dos veces, también simultáneo, descuenta una sola vez', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'MEDICAMENTO', true);
    const l = await lote(clinica, p, '10.00');
    const datos = atencion([insumo(p, l)]);
    await descontar(clinica, datos);
    await descontar(clinica, datos);
    expect(await saldo(l)).toBe('9.00');
    const nueva = atencion([insumo(p, l)]);
    const r = await Promise.allSettled([descontar(clinica, nueva), descontar(clinica, nueva)]);
    // Con la clave única `uq_movimiento_origen_linea`, el segundo falla o ya ve la línea: nunca dos salidas.
    expect(r.filter((x) => x.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
    expect(await saldo(l)).toBe('8.00');
    expect(await admin.movimientoInventario.count({ where: { loteId: l } })).toBe(2);
  });

  it('Escenario «Lote desconocido»: un lote de otra clínica no se toca y no queda nada del aviso (todo o nada)', async () => {
    const clinica = randomUUID();
    const otra = randomUUID();
    const p = await producto(clinica, 'MEDICAMENTO', true);
    const pOtra = await producto(otra, 'MEDICAMENTO', true);
    const bueno = await lote(clinica, p, '10.00');
    const ajeno = await lote(otra, pOtra, '10.00');
    await expect(
      descontar(clinica, atencion([insumo(p, bueno), insumo(pOtra, ajeno)])),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    expect(await saldo(bueno)).toBe('10.00');
    expect(await saldo(ajeno)).toBe('10.00');
    expect(
      await admin.movimientoInventario.count({ where: { clinicaId: { in: [clinica, otra] } } }),
    ).toBe(0);
  });

  it('Escenario «No facturable»: el insumo que no se cobra aparte también se descuenta (la facturación no cambia la salida)', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'INSUMO', false);
    const tecnico = await lote(clinica, p, '10.00', true);
    await descontar(
      clinica,
      atencion([{ ...insumo(p, null, '2'), facturable: false, nombre: 'Gasas' }]),
    );
    expect(await saldo(tecnico)).toBe('8.00');
  });

  it('Escenario «Sin insumos»: la atención sin insumos no escribe nada', async () => {
    const clinica = randomUUID();
    const r = await descontar(clinica, atencion([]));
    expect(r).toMatchObject({ descontadas: 0, yaRegistradas: 0, lotesNegativos: [] });
    expect(await admin.movimientoInventario.count({ where: { clinicaId: clinica } })).toBe(0);
  });

  it('Escenario «Lote desconocido»: un lote de otro producto o de otra sede de la misma clínica se rechaza sin tocar nada', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'MEDICAMENTO', true);
    const otroProducto = await producto(clinica, 'MEDICAMENTO', true);
    const delOtroProducto = await lote(clinica, otroProducto, '10.00');
    const deOtraSede = await lote(
      clinica,
      p,
      '10.00',
      false,
      'b2222222-2222-4222-8222-222222222222',
    );
    await expect(descontar(clinica, atencion([insumo(p, delOtroProducto)]))).rejects.toBeInstanceOf(
      LoteNoValidoError,
    );
    await expect(descontar(clinica, atencion([insumo(p, deOtraSede)]))).rejects.toBeInstanceOf(
      LoteNoValidoError,
    );
    expect(await saldo(delOtroProducto)).toBe('10.00');
    expect(await saldo(deOtraSede)).toBe('10.00');
    expect(await admin.movimientoInventario.count({ where: { clinicaId: clinica } })).toBe(0);
  });

  it('Caso límite: un lote vencido se descuenta', async () => {
    const clinica = randomUUID();
    const p = await producto(clinica, 'MEDICAMENTO', true);
    const l = randomUUID();
    await admin.lote.create({
      data: {
        id: l,
        clinicaId: clinica,
        sedeId: SEDE,
        productoId: p,
        codigoLote: 'VIEJO',
        fechaVencimiento: new Date('2026-01-01'),
        cantidadDisponible: '4.00',
        esTecnico: false,
        creadoEn: AHORA,
      },
    });
    await descontar(clinica, atencion([insumo(p, l, '2')]));
    expect(await saldo(l)).toBe('2.00');
  });
});
