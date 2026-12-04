// Feature M4-004
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): las
// consultas de existencias y kardex con su acceso a datos Prisma. Comprueba lo que el doble en memoria
// no puede: SC-001 (el saldo de cada lote es la suma de sus movimientos), el aislamiento entre
// clínicas y sedes con el verificador de `clinicaId`, el límite superior excluido del rango y el
// rendimiento de existencias con 3.000 productos (NFR-001, p95 < 300 ms). Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarExistenciasYKardexService } from '../../../src/application/services/inventario/consultar-existencias-y-kardex.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaExistenciasRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-existencias.repository';
import { PrismaKardexRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-kardex.repository';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const OTRA_SEDE = 'b2222222-2222-4222-8222-222222222222';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

describeConBaseDeDatos('PostgreSQL: existencias y kardex (M4-004)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: ConsultarExistenciasYKardexService;
  let movimientos: PrismaMovimientoInventarioRepository;
  let transaccion: TransaccionPrisma;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Ana',
    roles: ['AUX_FARMACIA'],
    sedes: [SEDE, OTRA_SEDE],
    zonaHoraria: 'America/Bogota',
  });
  const datosProducto = (clinicaId: string, id: string, codigo: string) => ({
    id,
    clinicaId,
    codigo,
    nombre: codigo,
    presentacion: 'Caja',
    categoria: 'MEDICAMENTO',
    unidad: 'TABLETA',
    requiereReceta: false,
    facturableEnAtencion: true,
    manejaLote: true,
    precioBase: '1000',
    categoriaImpuesto: 'EXCLUIDO',
    creadoPor: USUARIO,
    actualizadoPor: USUARIO,
  });
  const lote = (
    clinicaId: string,
    productoId: string,
    codigoLote: string,
    vence: string,
    sedeId = SEDE,
  ) =>
    admin.lote.create({
      data: {
        id: randomUUID(),
        clinicaId,
        sedeId,
        productoId,
        codigoLote,
        fechaVencimiento: new Date(`${vence}T00:00:00.000Z`),
        cantidadDisponible: '0',
      },
    });
  const mover = (
    clinicaId: string,
    productoId: string,
    loteId: string,
    cantidad: string,
    ocurridoEn: Date,
    referencia: string,
    sedeId = SEDE,
  ) =>
    transaccion.ejecutar((tx) =>
      movimientos.mover(
        clinicaId,
        sedeId,
        productoId,
        loteId,
        cantidad,
        {
          tipo: cantidad.startsWith('-') ? 'SALIDA_DISPENSACION' : 'ENTRADA',
          origenTipo: cantidad.startsWith('-') ? 'DISPENSACION' : 'ENTRADA',
          origenId: randomUUID(),
          origenLineaId: randomUUID(),
          referencia,
          costoUnitario: cantidad.startsWith('-') ? null : '850.00',
          ocurridoEn,
          registradoPor: null,
        },
        tx,
      ),
    );

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    movimientos = new PrismaMovimientoInventarioRepository(app);
    transaccion = new TransaccionPrisma(app as never);
    servicio = new ConsultarExistenciasYKardexService(
      new PrismaProductoRepository(app),
      new PrismaExistenciasRepository(app),
      new PrismaKardexRepository(app),
      { ahora: () => AHORA },
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('SC-001 y existencias: el saldo de cada lote es la suma de sus movimientos; el vencido no suma; el negativo resta', async () => {
    const clinicaId = randomUUID();
    const producto = randomUUID();
    await admin.producto.create({ data: datosProducto(clinicaId, producto, 'AMX-250') });
    await admin.productoSede.create({
      data: { productoId: producto, sedeId: SEDE, clinicaId, stockMinimo: '40' },
    });
    const a = await lote(clinicaId, producto, 'AMX-A', '2027-02-28');
    const neg = await lote(clinicaId, producto, 'AMX-NEG', '2027-01-31');
    const viejo = await lote(clinicaId, producto, 'AMX-VIEJO', '2026-12-03');
    await mover(
      clinicaId,
      producto,
      a.id,
      '100.00',
      new Date('2026-12-01T15:00:00Z'),
      'Entrada FV-1',
    );
    await mover(clinicaId, producto, a.id, '-10.00', new Date('2026-12-03T15:00:00Z'), 'RX-000045');
    await mover(
      clinicaId,
      producto,
      neg.id,
      '-3.00',
      new Date('2026-12-03T16:00:00Z'),
      'RX-000046',
    );
    await mover(
      clinicaId,
      producto,
      viejo.id,
      '9.00',
      new Date('2026-11-01T16:00:00Z'),
      'Entrada FV-0',
    );

    const fila = (await servicio.existencias(actorDe(clinicaId), SEDE, {})).items[0];
    expect(fila).toMatchObject({ existencia: '87.00', stockMinimo: '40.00', bajoMinimo: false });
    expect(fila.lotes.map((l) => [l.codigoLote, l.vencido])).toEqual([
      ['AMX-NEG', false],
      ['AMX-A', false],
      ['AMX-VIEJO', true],
    ]);
    const k = await servicio.kardex(actorDe(clinicaId), SEDE, {
      productoId: producto,
      desde: '2026-11-01',
      hasta: '2026-12-31',
    });
    for (const l of fila.lotes) {
      const suma = k.items
        .filter((m) => m.loteId === l.loteId)
        .reduce((s, m) => s.plus(m.cantidad), new Prisma.Decimal(0));
      expect(suma.toFixed(2)).toBe(l.cantidadDisponible);
    }
    expect(k.items.map((m) => m.referencia)).toEqual([
      'Entrada FV-0',
      'Entrada FV-1',
      'RX-000045',
      'RX-000046',
    ]);
  });

  it('el rango termina al final del día local `hasta` (límite superior excluido) y filtra por lote', async () => {
    const clinicaId = randomUUID();
    const producto = randomUUID();
    await admin.producto.create({ data: datosProducto(clinicaId, producto, 'AMX-250') });
    const a = await lote(clinicaId, producto, 'AMX-A', '2027-02-28');
    const b = await lote(clinicaId, producto, 'AMX-B', '2027-03-31');
    await mover(clinicaId, producto, a.id, '5.00', new Date('2026-12-04T04:59:00Z'), 'dia 3 23:59');
    await mover(clinicaId, producto, a.id, '5.00', new Date('2026-12-04T05:00:00Z'), 'dia 4 00:00');
    await mover(clinicaId, producto, b.id, '5.00', new Date('2026-12-05T04:59:00Z'), 'dia 4 23:59');
    await mover(clinicaId, producto, b.id, '5.00', new Date('2026-12-05T05:00:00Z'), 'dia 5 00:00');
    const dia4 = await servicio.kardex(actorDe(clinicaId), SEDE, {
      productoId: producto,
      desde: '2026-12-04',
      hasta: '2026-12-04',
    });
    expect(dia4.items.map((m) => m.referencia)).toEqual(['dia 4 00:00', 'dia 4 23:59']);
    const delB = await servicio.kardex(actorDe(clinicaId), SEDE, {
      productoId: producto,
      desde: '2026-12-01',
      hasta: '2026-12-31',
      loteId: b.id,
    });
    expect(delB.total).toBe(2);
  });

  it('aislamiento: otra clínica no ve productos ni movimientos, y otra sede no ve los lotes', async () => {
    const clinicaId = randomUUID();
    const producto = randomUUID();
    await admin.producto.create({ data: datosProducto(clinicaId, producto, 'AMX-250') });
    const a = await lote(clinicaId, producto, 'AMX-A', '2027-02-28');
    await mover(clinicaId, producto, a.id, '5.00', AHORA, 'Entrada FV-1');
    const otra = randomUUID();
    expect((await servicio.existencias(actorDe(otra), SEDE, {})).items).toEqual([]);
    await expect(
      servicio.kardex(actorDe(otra), SEDE, {
        productoId: producto,
        desde: '2026-12-01',
        hasta: '2026-12-31',
      }),
    ).rejects.toMatchObject({ codigoError: 'PRODUCTO_NO_ENCONTRADO' });
    const otraSede = await servicio.existencias(actorDe(clinicaId), OTRA_SEDE, {});
    expect(otraSede.items[0].lotes).toEqual([]);
    expect(otraSede.items[0].existencia).toBe('0.00');
  });

  it('NFR-001: existencias con 3.000 productos responde con p95 < 300 ms', async () => {
    const clinicaId = randomUUID();
    const ids = Array.from({ length: 3000 }, () => randomUUID());
    await admin.producto.createMany({
      data: ids.map((id, i) => datosProducto(clinicaId, id, `P-${String(i).padStart(4, '0')}`)),
    });
    await admin.lote.createMany({
      data: ids.slice(0, 1500).map((id, i) => ({
        id: randomUUID(),
        clinicaId,
        sedeId: SEDE,
        productoId: id,
        codigoLote: `L-${i}`,
        fechaVencimiento: new Date('2027-06-30T00:00:00.000Z'),
        cantidadDisponible: '10',
      })),
    });
    const tiempos: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now();
      await servicio.existencias(actorDe(clinicaId), SEDE, { pagina: 1 + (i % 5) });
      tiempos.push(performance.now() - t0);
    }
    tiempos.sort((x, y) => x - y);
    expect(tiempos[Math.floor(tiempos.length * 0.95) - 1]).toBeLessThan(300);
  }, 60_000);
});
