// Feature M4-004
// Acceso a datos Prisma de existencias y kardex con un cliente falso: filtro por clínica (y sede) en
// cada consulta, solo productos activos, lotes con saldo distinto de 0, cantidades como texto y rango
// de fechas con límite superior excluido. Lo que necesita PostgreSQL real está en test/integration.
import { Prisma } from '@prisma/client';
import { PrismaExistenciasRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-existencias.repository';
import { PrismaKardexRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-kardex.repository';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const PRODUCTO = 'e0000000-0000-4000-8000-000000000001';
const LOTE = 'aa000000-0000-4000-8000-000000000001';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

describe('PrismaExistenciasRepository', () => {
  const crear = () => {
    const producto = {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: PRODUCTO, codigo: 'AMX-250', nombre: 'Amoxicilina', unidad: 'TABLETA' },
        ]),
      count: jest.fn().mockResolvedValue(1),
    };
    const lote = {
      findMany: jest.fn().mockResolvedValue([
        {
          id: LOTE,
          clinicaId: CLINICA,
          sedeId: SEDE,
          productoId: PRODUCTO,
          codigoLote: 'AMX0925',
          fechaVencimiento: new Date('2027-09-30T00:00:00.000Z'),
          cantidadDisponible: new Prisma.Decimal('-3'),
          esTecnico: false,
          creadoEn: AHORA,
        },
      ]),
    };
    const productoSede = {
      findMany: jest
        .fn()
        .mockResolvedValue([{ productoId: PRODUCTO, stockMinimo: new Prisma.Decimal('50') }]),
    };
    return {
      producto,
      lote,
      productoSede,
      repo: new PrismaExistenciasRepository({ producto, lote, productoSede } as never),
    };
  };

  it('lista solo productos ACTIVOS de la clínica, con los lotes y el mínimo de la sede, y los importes como texto', async () => {
    const t = crear();
    const pagina = await t.repo.listar(
      CLINICA,
      SEDE,
      { q: 'amox', categoria: 'MEDICAMENTO' },
      { pagina: 2, tamanoPagina: 10 },
    );
    expect(t.producto.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          clinicaId: CLINICA,
          estado: 'ACTIVO',
          categoria: 'MEDICAMENTO',
        }),
        skip: 10,
        take: 10,
      }),
    );
    expect(t.lote.findMany).toHaveBeenCalledWith({
      where: {
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: { in: [PRODUCTO] },
        cantidadDisponible: { not: 0 },
      },
    });
    expect(t.productoSede.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clinicaId: CLINICA, sedeId: SEDE, productoId: { in: [PRODUCTO] } },
      }),
    );
    expect(pagina.total).toBe(1);
    expect(pagina.items[0]).toMatchObject({ productoId: PRODUCTO, stockMinimo: '50.00' });
    expect(pagina.items[0].lotes[0]).toMatchObject({
      cantidadDisponible: '-3.00',
      fechaVencimiento: '2027-09-30',
    });
  });

  it('un producto sin mínimo definido en la sede queda con 0.00; sin productos no consulta lotes', async () => {
    const t = crear();
    t.productoSede.findMany.mockResolvedValue([]);
    expect((await t.repo.listarTodos(CLINICA, SEDE, {}))[0].stockMinimo).toBe('0.00');
    t.producto.findMany.mockResolvedValue([]);
    t.lote.findMany.mockClear();
    expect(await t.repo.listarTodos(CLINICA, SEDE, {})).toEqual([]);
    expect(t.lote.findMany).not.toHaveBeenCalled();
  });

  it('un fallo de Prisma se reemplaza por un error sin datos de la consulta', async () => {
    const t = crear();
    t.producto.findMany.mockRejectedValue(
      new Error('select * from producto where nombre = secreto'),
    );
    await expect(
      t.repo.listar(CLINICA, SEDE, {}, { pagina: 1, tamanoPagina: 20 }),
    ).rejects.not.toThrow(/secreto/);
  });
});

describe('PrismaKardexRepository', () => {
  it('filtra por clínica, sede, producto y rango (hasta excluido), ordena del más antiguo y devuelve cantidades como texto', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'm0000000-0000-4000-8000-000000000001',
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: PRODUCTO,
        loteId: LOTE,
        tipo: 'SALIDA_DISPENSACION',
        cantidad: new Prisma.Decimal('-10'),
        saldoLote: new Prisma.Decimal('90'),
        origenTipo: 'DISPENSACION',
        origenId: 'bb000000-0000-4000-8000-000000000001',
        origenLineaId: 'cc000000-0000-4000-8000-000000000001',
        referencia: 'RX-000045',
        costoUnitario: null,
        ocurridoEn: AHORA,
        registradoPor: null,
        lote: { codigoLote: 'AMX0925' },
      },
    ]);
    const count = jest.fn().mockResolvedValue(1);
    const repo = new PrismaKardexRepository({ movimientoInventario: { findMany, count } } as never);
    const desde = new Date('2026-12-01T05:00:00Z');
    const hasta = new Date('2027-01-01T05:00:00Z');
    const pagina = await repo.listar(
      CLINICA,
      SEDE,
      PRODUCTO,
      { desde, hasta, loteId: LOTE },
      { pagina: 1, tamanoPagina: 20 },
    );
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          clinicaId: CLINICA,
          sedeId: SEDE,
          productoId: PRODUCTO,
          ocurridoEn: { gte: desde, lt: hasta },
          loteId: LOTE,
        },
        orderBy: [{ ocurridoEn: 'asc' }, { registradoEn: 'asc' }, { id: 'asc' }],
      }),
    );
    expect(pagina.items[0].codigoLote).toBe('AMX0925');
    expect(pagina.items[0].movimiento).toMatchObject({
      cantidad: '-10.00',
      saldoLote: '90.00',
      referencia: 'RX-000045',
    });
    expect(pagina.total).toBe(1);
  });
});
