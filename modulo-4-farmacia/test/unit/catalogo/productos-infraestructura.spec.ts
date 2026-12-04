// Feature M4-002
// Acceso a datos Prisma de productos con un cliente falso: el filtro por clínica en cada consulta, la
// traducción del índice único (P2002) a CODIGO_PRODUCTO_DUPLICADO, el control de versión en el
// `where`, que el precio viaje como texto y que el historial solo se agregue. Lo que necesita
// PostgreSQL real está en test/integration/catalogo.
import { Prisma } from '@prisma/client';
import { CodigoProductoDuplicadoError } from '../../../src/domain/errors/codigo-producto-duplicado.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import { StockMinimo } from '../../../src/domain/model/catalogo/stock-minimo';
import { PrismaProductoPrecioHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto-precio-historial.repository';
import { PrismaProductoSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto-sede.repository';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

const fila = {
  id: 'p0000000-0000-4000-8000-000000000001',
  clinicaId: CLINICA,
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  presentacion: 'Caja x 20 tabletas',
  categoria: 'MEDICAMENTO',
  unidad: 'TABLETA',
  requiereReceta: true,
  facturableEnAtencion: true,
  manejaLote: true,
  precioBase: new Prisma.Decimal('1200'),
  categoriaImpuesto: 'EXCLUIDO',
  proveedorPreferidoId: null,
  estado: 'ACTIVO',
  version: 3,
  creadoPor: 'u',
  creadoEn: AHORA,
  actualizadoPor: 'u',
  actualizadoEn: AHORA,
};

const producto = () =>
  new Producto({
    ...(Producto.crear(
      {
        id: fila.id,
        clinicaId: CLINICA,
        codigo: 'AMX-250',
        nombre: 'Amoxicilina 250 mg',
        presentacion: 'Caja x 20 tabletas',
        categoria: 'MEDICAMENTO',
        unidad: 'TABLETA',
        facturableEnAtencion: true,
        precioBase: '1300',
        categoriaImpuesto: 'EXCLUIDO',
      },
      AHORA,
    ) as object),
    version: 3,
  } as never);

const unico = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed on (clinica_id, codigo)', {
    code: 'P2002',
    clientVersion: 'x',
  });

const repo = (producto: Record<string, jest.Mock>) =>
  new PrismaProductoRepository({ producto } as never);

describe('PrismaProductoRepository', () => {
  it('buscar filtra por id Y clínica y rehidrata el precio como texto con 2 decimales', async () => {
    const findFirst = jest.fn().mockResolvedValue(fila);
    const p = await repo({ findFirst }).buscar(CLINICA, fila.id);
    expect(findFirst).toHaveBeenCalledWith({ where: { id: fila.id, clinicaId: CLINICA } });
    expect(p?.precioBase.texto).toBe('1200.00');
    expect(p?.version).toBe(3);
  });

  it('buscar devuelve nulo si no hay fila', async () => {
    expect(
      await repo({ findFirst: jest.fn().mockResolvedValue(null) }).buscar(CLINICA, 'x'),
    ).toBeNull();
  });

  it('listar filtra por clínica, solo activos por defecto, categoría y texto; ordena por nombre e id', async () => {
    const findMany = jest.fn().mockResolvedValue([fila]);
    const count = jest.fn().mockResolvedValue(1);
    const r = await repo({ findMany, count }).listar(
      CLINICA,
      { q: 'amox', categoria: 'MEDICAMENTO' },
      { pagina: 2, tamanoPagina: 10 },
    );
    const donde = findMany.mock.calls[0][0];
    expect(donde.where).toMatchObject({
      clinicaId: CLINICA,
      estado: 'ACTIVO',
      categoria: 'MEDICAMENTO',
    });
    expect(donde.where.OR).toHaveLength(3);
    expect(donde).toMatchObject({
      skip: 10,
      take: 10,
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    });
    expect(count).toHaveBeenCalledWith({ where: donde.where });
    expect(r.total).toBe(1);
  });

  it('listar con incluirArchivados no filtra por estado', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    await repo({ findMany, count: jest.fn().mockResolvedValue(0) }).listar(
      CLINICA,
      { incluirArchivados: true },
      { pagina: 1, tamanoPagina: 20 },
    );
    expect(findMany.mock.calls[0][0].where).toEqual({ clinicaId: CLINICA });
  });

  it('crear manda el precio como texto y la auditoría; un P2002 es CODIGO_PRODUCTO_DUPLICADO', async () => {
    const create = jest.fn().mockResolvedValue(fila);
    await repo({ create }).crear(producto(), 'u-1');
    const data = create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      clinicaId: CLINICA,
      precioBase: '1300.00',
      creadoPor: 'u-1',
      actualizadoPor: 'u-1',
    });
    expect(typeof data.precioBase).toBe('string');
    await expect(
      repo({ create: jest.fn().mockRejectedValue(unico()) }).crear(producto(), 'u-1'),
    ).rejects.toBeInstanceOf(CodigoProductoDuplicadoError);
  });

  it('guardar pone clínica y versión leída en el where y sube la versión; count 0 = false', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    expect(await repo({ updateMany }).guardar(producto(), 'u-2')).toBe(true);
    const arg = updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ id: fila.id, clinicaId: CLINICA, version: 3 });
    expect(arg.data).toMatchObject({ version: { increment: 1 }, actualizadoPor: 'u-2' });
    expect(arg.data).not.toHaveProperty('codigo');
    expect(
      await repo({ updateMany: jest.fn().mockResolvedValue({ count: 0 }) }).guardar(
        producto(),
        'u',
      ),
    ).toBe(false);
  });

  it('un error de Prisma que no es el índice único se reemplaza por uno sin los datos de la consulta', async () => {
    const malo = new Prisma.PrismaClientKnownRequestError('datos secretos: codigo=AMX', {
      code: 'P2025',
      clientVersion: 'x',
    });
    const error = await repo({ findFirst: jest.fn().mockRejectedValue(malo) })
      .buscar(CLINICA, 'x')
      .catch((e: Error) => e);
    expect((error as Error).message).toBe('Falló el acceso a datos de productos (P2025)');
  });
});

describe('PrismaProductoSedeRepository', () => {
  it('listarDe filtra por clínica y agrupa por producto; sin ids no consulta', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        productoId: 'p1',
        sedeId: SEDE,
        clinicaId: CLINICA,
        stockMinimo: new Prisma.Decimal('50'),
      },
    ]);
    const r = await new PrismaProductoSedeRepository({
      productoSede: { findMany },
    } as never).listarDe(CLINICA, ['p1']);
    expect(findMany.mock.calls[0][0].where).toEqual({
      clinicaId: CLINICA,
      productoId: { in: ['p1'] },
    });
    expect(r.get('p1')?.[0].stockMinimo).toBe('50.00');
    findMany.mockClear();
    expect(
      (
        await new PrismaProductoSedeRepository({ productoSede: { findMany } } as never).listarDe(
          CLINICA,
          [],
        )
      ).size,
    ).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('definir actualiza con clínica en el filtro y crea solo si no había fila', async () => {
    const updateMany = jest
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const create = jest.fn().mockResolvedValue({});
    const r = new PrismaProductoSedeRepository({ productoSede: { updateMany, create } } as never);
    await r.definir(CLINICA, 'p1', [
      StockMinimo.desdeGuardado(SEDE, '5'),
      StockMinimo.desdeGuardado('b2222222-2222-4222-8222-222222222222', '7'),
    ]);
    expect(updateMany.mock.calls[0][0].where).toEqual({
      clinicaId: CLINICA,
      productoId: 'p1',
      sedeId: SEDE,
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data).toMatchObject({ clinicaId: CLINICA, stockMinimo: '7.00' });
  });
});

describe('PrismaProductoPrecioHistorialRepository', () => {
  it('registrar solo crea (precios como texto) y listar filtra por clínica y producto, del más reciente al más antiguo', async () => {
    const create = jest.fn().mockResolvedValue({});
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'h1',
        clinicaId: CLINICA,
        productoId: 'p1',
        precioAnterior: null,
        precioNuevo: new Prisma.Decimal('1200'),
        categoriaAnterior: null,
        categoriaNueva: 'EXCLUIDO',
        cambiadoPor: 'u',
        cambiadoEn: AHORA,
      },
    ]);
    const cliente = { productoPrecioHistorial: { create, findMany } };
    const r = new PrismaProductoPrecioHistorialRepository(cliente as never);
    await r.registrar({
      id: 'h1',
      clinicaId: CLINICA,
      productoId: 'p1',
      precioAnterior: '1200.00',
      precioNuevo: '1300.00',
      categoriaAnterior: 'EXCLUIDO',
      categoriaNueva: 'GENERAL',
      cambiadoPor: 'u',
      cambiadoEn: AHORA,
    });
    expect(create.mock.calls[0][0].data).toMatchObject({
      precioAnterior: '1200.00',
      precioNuevo: '1300.00',
    });
    const lista = await r.listar(CLINICA, 'p1');
    expect(findMany.mock.calls[0][0]).toMatchObject({
      where: { clinicaId: CLINICA, productoId: 'p1' },
      orderBy: [{ cambiadoEn: 'desc' }, { id: 'desc' }],
    });
    expect(lista[0]).toMatchObject({ precioAnterior: null, precioNuevo: '1200.00' });
    // Sin operaciones de cambio ni de borrado.
    expect(
      Object.getOwnPropertyNames(PrismaProductoPrecioHistorialRepository.prototype).sort(),
    ).toEqual(['constructor', 'db', 'listar', 'registrar']);
  });
});
