// Feature M4-005
// Acceso a datos Prisma de ajustes con un cliente falso: el candado de fila del lote (UPDATE que suma
// 0, con clínica, sede y producto), la lectura del saldo vigente, el ajuste que solo se inserta con
// cantidades como texto y siempre con `clinicaId`. Lo que necesita PostgreSQL real está en
// test/integration.
import { Prisma } from '@prisma/client';
import { AjusteInventario } from '../../../src/domain/model/inventario/ajuste-inventario';
import { PrismaAjusteInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-ajuste-inventario.repository';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const PRODUCTO = 'e0000000-0000-4000-8000-000000000001';
const LOTE = 'aa000000-0000-4000-8000-000000000001';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

const filaLote = {
  id: LOTE,
  clinicaId: CLINICA,
  sedeId: SEDE,
  productoId: PRODUCTO,
  codigoLote: 'AMX0925',
  fechaVencimiento: new Date('2027-09-30T00:00:00.000Z'),
  cantidadDisponible: new Prisma.Decimal('10'),
  esTecnico: false,
  creadoEn: AHORA,
};

describe('PrismaAjusteInventarioRepository', () => {
  it('bloquearLote: UPDATE que suma 0 con clínica, sede y producto (candado de fila) y después lee el saldo vigente como texto', async () => {
    const orden: string[] = [];
    const updateMany = jest.fn().mockImplementation(async () => {
      orden.push('update');
      return { count: 1 };
    });
    const findFirst = jest.fn().mockImplementation(async () => {
      orden.push('lectura');
      return filaLote;
    });
    const lote = await new PrismaAjusteInventarioRepository({
      lote: { updateMany, findFirst },
    } as never).bloquearLote(CLINICA, SEDE, PRODUCTO, LOTE);
    const where = { id: LOTE, clinicaId: CLINICA, sedeId: SEDE, productoId: PRODUCTO };
    expect(updateMany).toHaveBeenCalledWith({
      where,
      data: { cantidadDisponible: { increment: '0' } },
    });
    expect(findFirst).toHaveBeenCalledWith({ where });
    expect(orden).toEqual(['update', 'lectura']);
    expect(lote).toMatchObject({ id: LOTE, cantidadDisponible: '10.00' });
  });

  it('bloquearLote: un lote que no es de esa clínica, sede y producto no se bloquea ni se lee (null)', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const findFirst = jest.fn();
    const lote = await new PrismaAjusteInventarioRepository({
      lote: { updateMany, findFirst },
    } as never).bloquearLote(CLINICA, SEDE, PRODUCTO, LOTE);
    expect(lote).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('bloquearLote: un fallo de la base se traduce a un error sin datos internos', async () => {
    const updateMany = jest.fn().mockRejectedValue(new Error('conexión caída con secreto'));
    await expect(
      new PrismaAjusteInventarioRepository({ lote: { updateMany } } as never).bloquearLote(
        CLINICA,
        SEDE,
        PRODUCTO,
        LOTE,
      ),
    ).rejects.toThrow('Falló el acceso a datos de lotes (Error)');
  });

  it('crear: inserta con clínica, tipo, cantidad y cantidad contada como texto, motivo y autor', async () => {
    const create = jest.fn().mockResolvedValue({});
    await new PrismaAjusteInventarioRepository({ ajusteInventario: { create } } as never).crear(
      new AjusteInventario({
        id: 'bb000000-0000-4000-8000-000000000001',
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: PRODUCTO,
        loteId: LOTE,
        tipo: 'NEGATIVO',
        cantidad: '2.00',
        cantidadContada: '8.00',
        motivo: 'CONTEO_FISICO',
        observacion: null,
        registradoPor: 'd0000000-0000-4000-8000-000000000001',
        registradoEn: AHORA,
      }),
    );
    expect(create).toHaveBeenCalledWith({
      data: {
        id: 'bb000000-0000-4000-8000-000000000001',
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: PRODUCTO,
        loteId: LOTE,
        tipo: 'NEGATIVO',
        cantidad: '2.00',
        cantidadContada: '8.00',
        motivo: 'CONTEO_FISICO',
        observacion: null,
        registradoPor: 'd0000000-0000-4000-8000-000000000001',
        registradoEn: AHORA,
      },
    });
  });

  it('caso límite «no se edita ni se borra»: el acceso a datos solo expone crear, bloquearLote y la lectura listarLotesDeProducto', () => {
    const metodos = Object.getOwnPropertyNames(PrismaAjusteInventarioRepository.prototype).filter(
      (m) => m !== 'constructor' && m !== 'db',
    );
    expect(metodos.sort()).toEqual(['bloquearLote', 'crear', 'listarLotesDeProducto']);
  });

  it('listarLotesDeProducto: trae todos los lotes de la clínica, sede y producto (también en 0: sin filtro de cantidad)', async () => {
    const findMany = jest.fn().mockResolvedValue([filaLote]);
    const lotes = await new PrismaAjusteInventarioRepository({
      lote: { findMany },
    } as never).listarLotesDeProducto(CLINICA, SEDE, PRODUCTO);
    expect(findMany).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, sedeId: SEDE, productoId: PRODUCTO },
      orderBy: [{ fechaVencimiento: { sort: 'asc', nulls: 'last' } }, { codigoLote: 'asc' }],
    });
    expect(lotes[0]).toMatchObject({ id: LOTE, cantidadDisponible: '10.00' });
  });
});
