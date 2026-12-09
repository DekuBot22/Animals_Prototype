// Feature M4-011
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado, incluida
// la migración 20261204001100): el acceso a datos de las alertas y de `configuracion_alertas`. Comprueba
// lo que el doble en memoria no puede: el aislamiento entre clínicas y sedes con el verificador de
// `clinicaId` (T006), los CHECK de 1 a 365 días y de la versión, el `updateMany` con versión, la carrera
// por la primera fila, que un archivado no da «Stock bajo», los límites de fecha de «Por vencer» con
// el tipo `date` de la base, la paridad entre el SQL de stock bajo y el dominio, y el rendimiento con
// 3.000 productos (NFR-001, p95 < 400 ms). Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarAlertasDeStockYVencimientoService } from '../../../src/application/services/inventario/consultar-alertas-de-stock-y-vencimiento.service';
import { alertaDeStockBajo } from '../../../src/domain/model/inventario/alerta';
import { Lote } from '../../../src/domain/model/inventario/lote';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaAlertasRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-alertas.repository';
import { PrismaConfiguracionAlertasRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-configuracion-alertas.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { codigoProductoDeUuid } from '../../support/codigo-producto-de-uuid';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const OTRA_SEDE = 'b2222222-2222-4222-8222-222222222222';
const AHORA = new Date('2026-12-04T15:30:00.000Z'); // 10:30 del 4 de diciembre en Bogotá
const HOY = '2026-12-04';

describeConBaseDeDatos('PostgreSQL: alertas de stock y vencimiento (M4-011)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let alertas: PrismaAlertasRepository;
  let servicio: ConsultarAlertasDeStockYVencimientoService;
  let configuraciones: PrismaConfiguracionAlertasRepository;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Ana',
    roles: ['AUX_FARMACIA', 'ADMIN_CLINICA'],
    sedes: [SEDE, OTRA_SEDE],
    zonaHoraria: 'America/Bogota',
  });
  const datosProducto = (clinicaId: string, id: string, codigo: string, estado = 'ACTIVO') => ({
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
    estado,
    creadoPor: USUARIO,
    actualizadoPor: USUARIO,
  });
  const datosLote = (
    clinicaId: string,
    productoId: string,
    codigoLote: string,
    vence: string | null,
    cantidad: string,
    sedeId = SEDE,
  ) => ({
    id: randomUUID(),
    clinicaId,
    sedeId,
    productoId,
    codigoLote,
    fechaVencimiento: vence ? new Date(`${vence}T00:00:00.000Z`) : null,
    cantidadDisponible: new Prisma.Decimal(cantidad),
    esTecnico: vence === null,
  });
  const minimo = (clinicaId: string, productoId: string, stockMinimo: string, sedeId = SEDE) => ({
    clinicaId,
    productoId,
    sedeId,
    stockMinimo: new Prisma.Decimal(stockMinimo),
  });

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    alertas = new PrismaAlertasRepository(app);
    configuraciones = new PrismaConfiguracionAlertasRepository(app);
    servicio = new ConsultarAlertasDeStockYVencimientoService(alertas, configuraciones, {
      ahora: () => AHORA,
    });
  });
  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('T006 aislamiento: lotes, mínimos y productos de otra clínica o de otra sede no generan alertas', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const pa = randomUUID();
    const pb = randomUUID();
    await admin.producto.createMany({
      data: [
        datosProducto(a, pa, codigoProductoDeUuid('AMX', pa)),
        datosProducto(b, pb, codigoProductoDeUuid('AMX', pb)),
      ],
    });
    await admin.productoSede.createMany({
      data: [minimo(a, pa, '50'), minimo(b, pb, '999'), minimo(a, pa, '999', OTRA_SEDE)],
    });
    await admin.lote.createMany({
      data: [
        datosLote(a, pa, 'LA', '2027-12-31', '30'),
        datosLote(a, pa, 'LA-OTRA-SEDE', '2026-01-01', '500', OTRA_SEDE),
        datosLote(a, pa, 'LA-VIG-OTRA-SEDE', '2027-12-31', '60', OTRA_SEDE),
        datosLote(b, pb, 'SIN-LOTE', null, '-7'),
        datosLote(b, pb, 'LB-VIEJO', '2026-01-01', '5'),
      ],
    });
    const lista = await servicio.listar(actorDe(a), SEDE, {});
    expect(lista.items.map((i) => [i.tipo, i.producto.productoId, i.cantidad])).toEqual([
      ['STOCK_BAJO', pa, '30.00'],
    ]);
    const otraSede = await servicio.listar(actorDe(a), OTRA_SEDE, {});
    expect(otraSede.items.map((i) => i.tipo)).toEqual(['STOCK_BAJO', 'VENCIDO']);
    expect((await servicio.resumen(actorDe(b), SEDE)).EXISTENCIA_NEGATIVA).toBe(1);
  });

  it('los cuatro tipos con la fecha `date` de la base: vence hoy y exactamente en 60 días entran, en 61 no, ayer es vencido, el 0 no alerta y un archivado no da «Stock bajo»', async () => {
    const c = randomUUID();
    const p = randomUUID();
    const archivado = randomUUID();
    await admin.producto.createMany({
      data: [
        datosProducto(c, p, codigoProductoDeUuid('P', p)),
        datosProducto(c, archivado, codigoProductoDeUuid('X', archivado), 'ARCHIVADO'),
      ],
    });
    await admin.productoSede.createMany({
      data: [minimo(c, p, '500'), minimo(c, archivado, '500')],
    });
    await admin.lote.createMany({
      data: [
        datosLote(c, p, 'HOY', '2026-12-04', '1'),
        datosLote(c, p, 'N60', '2027-02-02', '1'),
        datosLote(c, p, 'N61', '2027-02-03', '1'),
        datosLote(c, p, 'AYER', '2026-12-03', '5'),
        datosLote(c, p, 'CERO-V', '2026-11-01', '0'),
        datosLote(c, p, 'NEG', '2027-12-31', '-4'),
        datosLote(c, p, 'SIN-LOTE', null, '-2'),
        datosLote(c, archivado, 'ARCH-NEG', '2027-12-31', '-1'),
      ],
    });
    const lista = await servicio.listar(actorDe(c), SEDE, {});
    // Por tipo; las negativas por producto (P- antes que X-) y lote.
    expect(lista.items.map((i) => `${i.tipo}:${i.lote?.codigoLote ?? ''}`)).toEqual([
      'STOCK_BAJO:',
      'EXISTENCIA_NEGATIVA:NEG',
      'EXISTENCIA_NEGATIVA:SIN-LOTE',
      'EXISTENCIA_NEGATIVA:ARCH-NEG',
      'POR_VENCER:HOY',
      'POR_VENCER:N60',
      'VENCIDO:AYER',
    ]);
    expect(lista.items.find((i) => i.lote?.codigoLote === 'HOY')?.diasParaVencer).toBe(0);
    expect(lista.items.find((i) => i.lote?.codigoLote === 'N60')?.diasParaVencer).toBe(60);
    // Solo el producto activo tiene «Stock bajo»; el archivado no.
    expect(
      lista.items.filter((i) => i.tipo === 'STOCK_BAJO').map((i) => i.producto.productoId),
    ).toEqual([p]);
  });

  it('stock bajo: los candidatos SQL coinciden con el dominio para ayer, hoy, negativos, archivado, mínimo cero e igualdad', async () => {
    const clinicaId = randomUUID();
    const casos = [
      { codigo: 'VENCIDO-AYER', minimo: '10.00', lotes: [['AYER', '2026-12-03', '50.00']] },
      { codigo: 'VENCE-HOY', minimo: '10.00', lotes: [['HOY', HOY, '20.00']] },
      {
        codigo: 'NEGATIVO-TECNICO',
        minimo: '1.00',
        lotes: [
          ['POSITIVO', HOY, '1.00'],
          ['SIN-LOTE', null, '-2.00'],
        ],
      },
      {
        codigo: 'NEGATIVO-VIGENTE',
        minimo: '10.00',
        lotes: [
          ['POSITIVO', HOY, '10.00'],
          ['NEGATIVO', HOY, '-0.01'],
        ],
      },
      {
        codigo: 'NEGATIVO-VENCIDO',
        minimo: '10.00',
        lotes: [
          ['POSITIVO', HOY, '10.00'],
          ['NEGATIVO', '2026-12-03', '-0.01'],
        ],
      },
      { codigo: 'ARCHIVADO', estado: 'ARCHIVADO', minimo: '5.00', lotes: [] },
      { codigo: 'MINIMO-CERO', minimo: '0.00', lotes: [['SIN-LOTE', null, '-2.00']] },
      {
        codigo: 'IGUAL-AL-MINIMO',
        minimo: '0.30',
        lotes: [
          ['A', HOY, '0.10'],
          ['B', HOY, '0.20'],
        ],
      },
      { codigo: 'SIN-LOTES', minimo: '1.00', lotes: [] },
    ] satisfies {
      codigo: string;
      estado?: string;
      minimo: string;
      lotes: [codigo: string, vence: string | null, cantidad: string][];
    }[];
    const datos = casos.map(({ codigo, estado, minimo: stockMinimo, lotes }) => {
      const producto = datosProducto(clinicaId, randomUUID(), codigo, estado);
      return {
        producto,
        stockMinimo,
        lotes: lotes.map(([codigoLote, vence, cantidad]) =>
          datosLote(clinicaId, producto.id, codigoLote, vence, cantidad),
        ),
      };
    });
    await admin.producto.createMany({ data: datos.map(({ producto }) => producto) });
    await admin.productoSede.createMany({
      data: datos.map(({ producto, stockMinimo }) => minimo(clinicaId, producto.id, stockMinimo)),
    });
    await admin.lote.createMany({ data: datos.flatMap(({ lotes }) => lotes) });

    const dominio = datos.flatMap(({ producto, stockMinimo, lotes }) => {
      if (producto.estado !== 'ACTIVO') return [];
      const alerta = alertaDeStockBajo(
        {
          productoId: producto.id,
          codigo: producto.codigo,
          nombre: producto.nombre,
          unidad: producto.unidad,
        },
        stockMinimo,
        lotes.map(
          (lote) =>
            new Lote({
              ...lote,
              fechaVencimiento: lote.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
              cantidadDisponible: lote.cantidadDisponible.toFixed(2),
              creadoEn: AHORA,
            }),
        ),
        HOY,
      );
      return alerta ? [alerta] : [];
    });
    const candidatos = await alertas.candidatosStockBajo(clinicaId, SEDE, HOY);

    expect(candidatos.map(({ codigo }) => codigo).sort()).toEqual(
      dominio.map(({ producto }) => producto.codigo).sort(),
    );
    const lista = await servicio.listar(actorDe(clinicaId), SEDE, { tipo: 'STOCK_BAJO' });
    expect(lista.items).toEqual(
      dominio.sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre)),
    );
  });

  it('configuración: crea con versión 1, rechaza la creación repetida (carrera), actualiza solo con la versión actual y respeta el CHECK de 1 a 365', async () => {
    const c = randomUUID();
    expect(await configuraciones.buscar(c)).toBeNull();
    expect(
      await configuraciones.crear({ clinicaId: c, diasAvisoVencimiento: 90, version: 1 }),
    ).toBe(true);
    expect(
      await configuraciones.crear({ clinicaId: c, diasAvisoVencimiento: 30, version: 1 }),
    ).toBe(false);
    expect(await configuraciones.actualizar(c, 120, 1)).toBe(true);
    expect(await configuraciones.actualizar(c, 10, 1)).toBe(false);
    expect(await configuraciones.buscar(c)).toEqual({
      clinicaId: c,
      diasAvisoVencimiento: 120,
      version: 2,
    });
    await expect(
      admin.configuracionAlertas.update({
        where: { clinicaId: c },
        data: { diasAvisoVencimiento: 0 },
      }),
    ).rejects.toThrow();
    await expect(
      admin.configuracionAlertas.update({
        where: { clinicaId: c },
        data: { diasAvisoVencimiento: 366 },
      }),
    ).rejects.toThrow();
    // Dos cambios simultáneos con la misma versión: solo uno gana.
    const [x, y] = await Promise.all([
      configuraciones.actualizar(c, 20, 2),
      configuraciones.actualizar(c, 25, 2),
    ]);
    expect([x, y].filter(Boolean)).toHaveLength(1);
  });

  it('escenario «Días» de punta a punta: 60 → 90 con la configuración en la base', async () => {
    const c = randomUUID();
    const p = randomUUID();
    await admin.producto.create({ data: datosProducto(c, p, codigoProductoDeUuid('D', p)) });
    await admin.lote.createMany({
      data: [datosLote(c, p, 'N61', '2027-02-03', '1'), datosLote(c, p, 'N90', '2027-03-04', '1')],
    });
    expect((await servicio.listar(actorDe(c), SEDE, {})).items).toEqual([]);
    await servicio.cambiarConfiguracion(actorDe(c), { diasAvisoVencimiento: 90 });
    expect(
      (await servicio.listar(actorDe(c), SEDE, {})).items.map((i) => i.diasParaVencer),
    ).toEqual([61, 90]);
  });

  it('NFR-001: con 3.000 productos (la mitad con mínimo) y 6.000 lotes, las alertas y el resumen responden con p95 < 400 ms', async () => {
    const c = randomUUID();
    const ids = Array.from({ length: 3000 }, () => randomUUID());
    await admin.producto.createMany({
      data: ids.map((id, n) => datosProducto(c, id, `BULK-${String(n).padStart(4, '0')}`)),
    });
    await admin.productoSede.createMany({
      data: ids.filter((_, n) => n % 2 === 0).map((id) => minimo(c, id, '50')),
    });
    await admin.lote.createMany({
      data: ids.flatMap((id, n) => [
        datosLote(c, id, `L${n}`, '2027-12-31', n % 3 === 0 ? '5' : '500'),
        datosLote(
          c,
          id,
          `V${n}`,
          n % 10 === 0 ? '2026-11-01' : '2028-06-30',
          n % 7 === 0 ? '-1' : '3',
        ),
      ]),
    });
    // La base de prueba recién cargada carece de estadísticas. En producción las mantiene autovacuum.
    await admin.$executeRaw`ANALYZE producto`;
    await admin.$executeRaw`ANALYZE producto_sede`;
    await admin.$executeRaw`ANALYZE lote`;
    const tiempos: number[] = [];
    for (let n = 0; n < 30; n += 1) {
      const inicio = process.hrtime.bigint();
      if (n % 2 === 0) await servicio.listar(actorDe(c), SEDE, {});
      else await servicio.resumen(actorDe(c), SEDE);
      tiempos.push(Number(process.hrtime.bigint() - inicio) / 1e6);
    }
    tiempos.sort((x, y) => x - y);
    expect(tiempos[Math.floor(tiempos.length * 0.95)]).toBeLessThan(400);
  }, 180_000);
});
