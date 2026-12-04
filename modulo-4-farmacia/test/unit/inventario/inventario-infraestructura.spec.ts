// Feature M4-003
// Acceso a datos Prisma de inventario con un cliente falso: el filtro por clínica en cada consulta,
// que el lote se cree sin romper la transacción en una carrera, que `mover` use el incremento de la
// base (sin leer antes) y escriba el saldo que esa sentencia devolvió, el kardex que solo recibe
// inserciones y las cantidades como texto. Lo que necesita PostgreSQL real está en test/integration.
import { Prisma } from '@prisma/client';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { EntradaMercancia } from '../../../src/domain/model/inventario/entrada-mercancia';
import { Lote } from '../../../src/domain/model/inventario/lote';
import { PrismaMovimientosProductoAdapter } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimientos-producto.adapter';
import { PrismaEntradaItemRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-entrada-item.repository';
import { PrismaEntradaMercanciaRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-entrada-mercancia.repository';
import { PrismaLoteRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const PRODUCTO = 'e0000000-0000-4000-8000-000000000001';
const LOTE = 'aa000000-0000-4000-8000-000000000001';
const ENTRADA = 'bb000000-0000-4000-8000-000000000001';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

const filaLote = {
  id: LOTE,
  clinicaId: CLINICA,
  sedeId: SEDE,
  productoId: PRODUCTO,
  codigoLote: 'AMX0925',
  fechaVencimiento: new Date('2027-09-30T00:00:00.000Z'),
  cantidadDisponible: new Prisma.Decimal('20'),
  esTecnico: false,
  creadoEn: AHORA,
};

const origen = {
  tipo: 'ENTRADA' as const,
  origenTipo: 'ENTRADA' as const,
  origenId: ENTRADA,
  origenLineaId: 'cc000000-0000-4000-8000-000000000001',
  referencia: 'Entrada FV-1',
  costoUnitario: '850.00',
  ocurridoEn: AHORA,
  registradoPor: 'd0000000-0000-4000-8000-000000000001',
};

describe('PrismaLoteRepository', () => {
  const nuevo = () =>
    Lote.nuevo(
      {
        id: LOTE,
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: PRODUCTO,
        codigoLote: 'AMX0925',
        fechaVencimiento: '2027-09-30',
      },
      AHORA,
    );

  it('asegurar inserta sin fallar si ya existe (ON CONFLICT DO NOTHING) y lee con clínica; vencimiento como YYYY-MM-DD y cantidad como texto', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 0 });
    const findFirst = jest.fn().mockResolvedValue(filaLote);
    const lote = await new PrismaLoteRepository({
      lote: { createMany, findFirst },
    } as never).asegurar(nuevo());
    expect(createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          clinicaId: CLINICA,
          sedeId: SEDE,
          fechaVencimiento: new Date('2027-09-30T00:00:00.000Z'),
          cantidadDisponible: '0.00',
        }),
      ],
      skipDuplicates: true,
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, sedeId: SEDE, productoId: PRODUCTO, codigoLote: 'AMX0925' },
    });
    expect(lote).toMatchObject({ fechaVencimiento: '2027-09-30', cantidadDisponible: '20.00' });
  });

  it('un fallo de la base se reemplaza por un error sin datos de la consulta', async () => {
    const createMany = jest.fn().mockRejectedValue(new Error('detalle con datos: AMX0925'));
    const error = await new PrismaLoteRepository({ lote: { createMany } } as never)
      .asegurar(nuevo())
      .catch((e: Error) => e);
    expect((error as Error).message).not.toContain('AMX0925');
  });
});

describe('PrismaMovimientoInventarioRepository.mover', () => {
  const cliente = () => {
    const update = jest.fn().mockResolvedValue({ cantidadDisponible: new Prisma.Decimal('70') });
    const create = jest.fn().mockResolvedValue({});
    const findFirst = jest.fn();
    const findUnique = jest.fn();
    return {
      update,
      create,
      findFirst,
      findUnique,
      repo: new PrismaMovimientoInventarioRepository({
        lote: { update, findFirst, findUnique },
        movimientoInventario: { create },
      } as never),
    };
  };

  it('suma con increment en la misma sentencia (sin leer antes), valida lote+clínica+sede+producto y graba el saldo que devolvió', async () => {
    const c = cliente();
    const r = await c.repo.mover(CLINICA, SEDE, PRODUCTO, LOTE, '50.00', origen);
    expect(c.update).toHaveBeenCalledWith({
      where: { id: LOTE, clinicaId: CLINICA, sedeId: SEDE, productoId: PRODUCTO },
      data: { cantidadDisponible: { increment: '50.00' } },
      select: { cantidadDisponible: true },
    });
    expect(c.findFirst).not.toHaveBeenCalled();
    expect(c.findUnique).not.toHaveBeenCalled();
    const grabado = c.create.mock.calls[0][0].data;
    expect(grabado).toMatchObject({
      clinicaId: CLINICA,
      loteId: LOTE,
      tipo: 'ENTRADA',
      cantidad: '50.00',
      costoUnitario: '850.00',
      origenLineaId: origen.origenLineaId,
    });
    expect(String(grabado.saldoLote)).toBe('70');
    expect(r.saldoLote).toBe('70.00');
  });

  it('un lote que no es de esa clínica, sede o producto (P2025) es LOTE_NO_VALIDO y no escribe el movimiento', async () => {
    const c = cliente();
    c.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('No record', { code: 'P2025', clientVersion: 'x' }),
    );
    await expect(
      c.repo.mover(CLINICA, SEDE, PRODUCTO, LOTE, '5.00', origen),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    expect(c.create).not.toHaveBeenCalled();
  });

  it('rechaza antes de tocar la base un signo que no corresponde al tipo', async () => {
    const c = cliente();
    await expect(c.repo.mover(CLINICA, SEDE, PRODUCTO, LOTE, '-5.00', origen)).rejects.toThrow(
      RangeError,
    );
    expect(c.update).not.toHaveBeenCalled();
  });

  it('el kardex solo recibe inserciones: el adaptador no expone cambio ni borrado', () => {
    expect(
      Object.getOwnPropertyNames(PrismaMovimientoInventarioRepository.prototype).sort(),
    ).toEqual(['constructor', 'db', 'mover']);
  });
});

describe('PrismaEntradaMercanciaRepository', () => {
  const fila = {
    id: ENTRADA,
    clinicaId: CLINICA,
    sedeId: SEDE,
    proveedorId: 'f1111111-1111-4111-8111-111111111111',
    documentoProveedor: 'FV-1',
    recibidaEn: AHORA,
    recibidaPor: 'd0000000-0000-4000-8000-000000000001',
    observaciones: null,
  };

  it('listar filtra por clínica y sede, aplica proveedor y rango [desde, hasta) y pagina con total', async () => {
    const findMany = jest.fn().mockResolvedValue([fila]);
    const count = jest.fn().mockResolvedValue(41);
    const repo = new PrismaEntradaMercanciaRepository({
      entradaMercancia: { findMany, count },
    } as never);
    const desde = new Date('2026-12-04T05:00:00Z');
    const hasta = new Date('2026-12-05T05:00:00Z');
    const pagina = await repo.listar(
      CLINICA,
      SEDE,
      { desde, hasta, proveedorId: fila.proveedorId },
      { pagina: 3, tamanoPagina: 20 },
    );
    const donde = {
      clinicaId: CLINICA,
      sedeId: SEDE,
      proveedorId: fila.proveedorId,
      recibidaEn: { gte: desde, lt: hasta },
    };
    expect(findMany).toHaveBeenCalledWith({
      where: donde,
      orderBy: [{ recibidaEn: 'desc' }, { id: 'desc' }],
      skip: 40,
      take: 20,
    });
    expect(count).toHaveBeenCalledWith({ where: donde });
    expect(pagina).toMatchObject({ total: 41, pagina: 3, tamanoPagina: 20 });
    expect(pagina.items[0]).toBeInstanceOf(EntradaMercancia);
  });

  it('buscar filtra por id Y clínica; no hay cambio ni borrado', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repo = new PrismaEntradaMercanciaRepository({ entradaMercancia: { findFirst } } as never);
    expect(await repo.buscar(CLINICA, ENTRADA)).toBeNull();
    expect(findFirst).toHaveBeenCalledWith({ where: { id: ENTRADA, clinicaId: CLINICA } });
    expect(Object.getOwnPropertyNames(PrismaEntradaMercanciaRepository.prototype).sort()).toEqual([
      'buscar',
      'constructor',
      'crear',
      'db',
      'listar',
    ]);
  });
});

describe('PrismaEntradaItemRepository', () => {
  it('listarDe filtra por clínica, trae el lote, agrupa por entrada y devuelve cantidades como texto', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'cc000000-0000-4000-8000-000000000001',
        clinicaId: CLINICA,
        entradaId: ENTRADA,
        orden: 1,
        productoId: PRODUCTO,
        loteId: LOTE,
        cantidad: new Prisma.Decimal('100'),
        costoUnitario: new Prisma.Decimal('850.5'),
        lote: { codigoLote: 'AMX0925', fechaVencimiento: new Date('2027-09-30T00:00:00Z') },
      },
    ]);
    const repo = new PrismaEntradaItemRepository({ entradaItem: { findMany } } as never);
    const mapa = await repo.listarDe(CLINICA, [ENTRADA]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicaId: CLINICA, entradaId: { in: [ENTRADA] } } }),
    );
    expect(mapa.get(ENTRADA)?.[0]).toMatchObject({
      cantidad: '100.00',
      costoUnitario: '850.50',
      codigoLote: 'AMX0925',
      fechaVencimiento: '2027-09-30',
    });
    expect(Object.getOwnPropertyNames(PrismaEntradaItemRepository.prototype).sort()).toEqual([
      'constructor',
      'crear',
      'db',
      'listarDe',
    ]);
  });

  it('sin entradas no consulta', async () => {
    const findMany = jest.fn();
    const repo = new PrismaEntradaItemRepository({ entradaItem: { findMany } } as never);
    expect((await repo.listarDe(CLINICA, [])).size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('PrismaMovimientosProductoAdapter (T025 de M4-002: reemplaza al provisional)', () => {
  it('con un movimiento del producto en la clínica responde true; sin ninguno, false; siempre filtra por clínica', async () => {
    const findFirst = jest.fn().mockResolvedValueOnce({ id: 'x' }).mockResolvedValueOnce(null);
    const adaptador = new PrismaMovimientosProductoAdapter({
      movimientoInventario: { findFirst },
    } as never);
    expect(await adaptador.tieneMovimientos(CLINICA, PRODUCTO)).toBe(true);
    expect(await adaptador.tieneMovimientos(CLINICA, PRODUCTO)).toBe(false);
    expect(findFirst).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, productoId: PRODUCTO },
      select: { id: true },
    });
  });
});
