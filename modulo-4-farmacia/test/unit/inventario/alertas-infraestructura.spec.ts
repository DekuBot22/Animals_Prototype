// Feature M4-011
// Acceso a datos Prisma de las alertas con un cliente falso: cada consulta filtra por clínica y sede, el
// filtro agregado de stock bajo, de negativos y de vencimiento se hace en la base (NFR-001), las cantidades
// salen como texto, la configuración comprueba y sube la versión en una sola sentencia y un fallo de la
// base no deja pasar el mensaje de Prisma. Lo que necesita PostgreSQL real está en test/integration.
import { Prisma } from '@prisma/client';
import { PrismaAlertasRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-alertas.repository';
import { PrismaConfiguracionAlertasRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-configuracion-alertas.repository';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const P1 = 'e0000000-0000-4000-8000-000000000001';
const P2 = 'e0000000-0000-4000-8000-000000000002';
const AHORA = new Date('2026-12-04T15:30:00.000Z');
const HOY = '2026-12-04';

const fila = (id: string, productoId: string, cantidad: string, vence: string | null) => ({
  id,
  clinicaId: CLINICA,
  sedeId: SEDE,
  productoId,
  codigoLote: vence ? `L-${id.slice(-2)}` : 'SIN-LOTE',
  fechaVencimiento: vence ? new Date(`${vence}T00:00:00.000Z`) : null,
  cantidadDisponible: new Prisma.Decimal(cantidad),
  esTecnico: vence === null,
  creadoEn: AHORA,
});

describe('PrismaAlertasRepository', () => {
  const crear = () => {
    const lote = { findMany: jest.fn(), create: jest.fn(), updateMany: jest.fn() };
    const productoSede = { findMany: jest.fn() };
    const $queryRaw = jest.fn();
    const prisma = { lote, productoSede, $queryRaw };
    return { ...prisma, repo: new PrismaAlertasRepository(prisma as never) };
  };

  it('stock bajo: una consulta agregada por clínica y sede devuelve solo candidatos y sus lotes', async () => {
    const t = crear();
    const amoxicilina = {
      productoId: P1,
      codigo: 'AMX',
      nombre: 'Amoxicilina',
      unidad: 'TABLETA',
      stockMinimo: new Prisma.Decimal('50'),
    };
    const lotes = [
      fila('aa000000-0000-4000-8000-000000000001', P1, '30', '2027-06-30'),
      fila('aa000000-0000-4000-8000-000000000002', P1, '-1.5', null),
    ];
    t.$queryRaw.mockResolvedValue([
      ...lotes.map(({ id, ...lote }) => ({ ...amoxicilina, ...lote, loteId: id })),
      {
        productoId: P2,
        codigo: 'GAS',
        nombre: 'Gasas',
        unidad: 'UNIDAD',
        stockMinimo: new Prisma.Decimal('1'),
        loteId: null,
      },
    ]);

    const r = await t.repo.candidatosStockBajo(CLINICA, SEDE, HOY);

    expect(t.$queryRaw).toHaveBeenCalledTimes(1);
    expect(t.productoSede.findMany).not.toHaveBeenCalled();
    expect(t.lote.findMany).not.toHaveBeenCalled();
    const [fragmentos, ...parametros] = t.$queryRaw.mock.calls[0];
    const sql = (fragmentos as TemplateStringsArray).join('?').replace(/\s+/g, ' ');
    expect(parametros).toEqual([HOY, CLINICA, SEDE]);
    expect(sql).toContain('ps.clinica_id = ?::uuid AND ps.sede_id = ?::uuid');
    expect(sql).toContain("ps.stock_minimo > 0 AND p.estado = 'ACTIVO'");
    expect(sql).toContain('GROUP BY');
    expect(sql).toContain('HAVING COALESCE(SUM(vigente.cantidad_disponible), 0) < ps.stock_minimo');
    expect(sql).toContain(
      'vigente.fecha_vencimiento IS NULL OR vigente.fecha_vencimiento >= ?::date',
    );
    expect(sql).toContain('FROM candidatos c LEFT JOIN lote l');
    expect(r).toMatchObject([
      {
        productoId: P1,
        codigo: 'AMX',
        stockMinimo: '50.00',
        lotes: [
          { cantidadDisponible: '30.00', fechaVencimiento: '2027-06-30' },
          { cantidadDisponible: '-1.50', codigoLote: 'SIN-LOTE', fechaVencimiento: null },
        ],
      },
      { productoId: P2, codigo: 'GAS', stockMinimo: '1.00', lotes: [] },
    ]);
  });

  it('sin candidatos devuelve una lista vacía con una sola consulta', async () => {
    const t = crear();
    t.$queryRaw.mockResolvedValue([]);
    expect(await t.repo.candidatosStockBajo(CLINICA, SEDE, HOY)).toEqual([]);
    expect(t.$queryRaw).toHaveBeenCalledTimes(1);
    expect(t.lote.findMany).not.toHaveBeenCalled();
  });

  it('lotes: UNA consulta filtrada por clínica y sede con los negativos o los positivos con fecha hasta el límite (incluido), sin el técnico en la rama de fechas, y con el producto incluido', async () => {
    const t = crear();
    t.lote.findMany.mockResolvedValue([
      {
        ...fila('aa000000-0000-4000-8000-000000000003', P2, '5.5', '2026-11-01'),
        producto: { id: P2, codigo: 'GAS', nombre: 'Gasas', unidad: 'UNIDAD' },
      },
      {
        ...fila('aa000000-0000-4000-8000-000000000004', P2, '-2', null),
        producto: { id: P2, codigo: 'GAS', nombre: 'Gasas', unidad: 'UNIDAD' },
      },
    ]);
    const r = await t.repo.lotesConAlerta(CLINICA, SEDE, '2027-02-02');
    expect(t.lote.findMany).toHaveBeenCalledTimes(1);
    expect(t.lote.findMany).toHaveBeenCalledWith({
      where: {
        clinicaId: CLINICA,
        sedeId: SEDE,
        OR: [
          { cantidadDisponible: { lt: 0 } },
          {
            cantidadDisponible: { gt: 0 },
            esTecnico: false,
            fechaVencimiento: { lte: new Date('2027-02-02T00:00:00.000Z') },
          },
        ],
      },
      include: { producto: { select: { id: true, codigo: true, nombre: true, unidad: true } } },
    });
    expect(r.map((x) => [x.lote.cantidadDisponible, x.producto.codigo])).toEqual([
      ['5.50', 'GAS'],
      ['-2.00', 'GAS'],
    ]);
    expect(r[1].lote).toMatchObject({ codigoLote: 'SIN-LOTE', fechaVencimiento: null });
    expect(r[0].producto).toEqual({
      productoId: P2,
      codigo: 'GAS',
      nombre: 'Gasas',
      unidad: 'UNIDAD',
    });
  });

  it('solo lee (ninguna escritura) y un fallo de la base no deja pasar el mensaje de Prisma con los datos de la consulta', async () => {
    const t = crear();
    t.lote.findMany.mockResolvedValue([]);
    await t.repo.lotesConAlerta(CLINICA, SEDE, '2027-02-02');
    expect(t.lote.create).not.toHaveBeenCalled();
    expect(t.lote.updateMany).not.toHaveBeenCalled();
    t.lote.findMany.mockRejectedValueOnce(new Error('SELECT * FROM lote -- clave secreta'));
    const fallo = await t.repo.lotesConAlerta(CLINICA, SEDE, '2027-02-02').catch((e: Error) => e);
    expect((fallo as Error).message).not.toContain('secreta');
    t.$queryRaw.mockRejectedValueOnce(new Error('SELECT * -- clave secreta'));
    const fallo2 = await t.repo.candidatosStockBajo(CLINICA, SEDE, HOY).catch((e: Error) => e);
    expect((fallo2 as Error).message).not.toContain('secreta');
  });
});

describe('PrismaConfiguracionAlertasRepository', () => {
  const crear = () => {
    const configuracionAlertas = {
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    };
    return {
      configuracionAlertas,
      repo: new PrismaConfiguracionAlertasRepository({ configuracionAlertas } as never),
    };
  };

  it('busca siempre por clínica y devuelve nulo si no hay fila', async () => {
    const t = crear();
    t.configuracionAlertas.findFirst.mockResolvedValueOnce(null);
    expect(await t.repo.buscar(CLINICA)).toBeNull();
    t.configuracionAlertas.findFirst.mockResolvedValueOnce({
      clinicaId: CLINICA,
      diasAvisoVencimiento: 90,
      version: 3,
    });
    expect(await t.repo.buscar(CLINICA)).toEqual({
      clinicaId: CLINICA,
      diasAvisoVencimiento: 90,
      version: 3,
    });
    expect(t.configuracionAlertas.findFirst).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA },
    });
  });

  it('crea la primera fila; si otra petición ya la creó (clave primaria repetida) responde false, no un error', async () => {
    const t = crear();
    t.configuracionAlertas.create.mockResolvedValueOnce({});
    expect(await t.repo.crear({ clinicaId: CLINICA, diasAvisoVencimiento: 90, version: 1 })).toBe(
      true,
    );
    expect(t.configuracionAlertas.create).toHaveBeenCalledWith({
      data: { clinicaId: CLINICA, diasAvisoVencimiento: 90, version: 1 },
    });
    t.configuracionAlertas.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed on secreto', {
        code: 'P2002',
        clientVersion: '5.22.0',
      }),
    );
    expect(await t.repo.crear({ clinicaId: CLINICA, diasAvisoVencimiento: 90, version: 1 })).toBe(
      false,
    );
    t.configuracionAlertas.create.mockRejectedValueOnce(new Error('boom secreto'));
    const fallo = await t.repo
      .crear({ clinicaId: CLINICA, diasAvisoVencimiento: 90, version: 1 })
      .catch((e: Error) => e);
    expect((fallo as Error).message).not.toContain('secreto');
  });

  it('actualiza con clínica y versión en el where y sube la versión en la misma sentencia; cero filas es conflicto', async () => {
    const t = crear();
    t.configuracionAlertas.updateMany.mockResolvedValueOnce({ count: 1 });
    expect(await t.repo.actualizar(CLINICA, 30, 2)).toBe(true);
    expect(t.configuracionAlertas.updateMany).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, version: 2 },
      data: { diasAvisoVencimiento: 30, version: { increment: 1 } },
    });
    t.configuracionAlertas.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await t.repo.actualizar(CLINICA, 30, 2)).toBe(false);
  });
});
