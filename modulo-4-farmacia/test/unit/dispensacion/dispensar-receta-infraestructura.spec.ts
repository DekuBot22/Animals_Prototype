// Feature M4-009
// Acceso a datos Prisma de la dispensación con un cliente falso: la clínica siempre en el filtro, el candado
// de fila antes de leer, las cantidades como texto, las líneas con su lote (nulo si el producto no maneja
// lote) y el mapeo de filas a dominio. Lo que necesita PostgreSQL real está en test/integration.
import { Dispensacion } from '../../../src/domain/model/dispensacion/dispensacion';
import { LineaDispensada } from '../../../src/domain/model/dispensacion/linea-dispensada';
import { PrismaDispensacionItemRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-dispensacion-item.repository';
import { PrismaDispensacionRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-dispensacion.repository';
import { PrismaRecetaParaDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-para-dispensar.repository';
import { DispensacionEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/dispensacion-eventos.outbox';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b01';
const RECETA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
const TX = {} as never;
const I1 = 'aa800000-0000-4000-8000-0000000000a1';
const I2 = 'aa800000-0000-4000-8000-0000000000a2';
const M1 = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const M2 = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e10';
const P1 = 'ff66aa77-bb88-4c99-8d00-e3f4a5b6c7d8';
const D1 = 'bb900000-0000-4000-8000-0000000000d1';
const U1 = '7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2911';
const L1 = 'aa000000-0000-4000-8000-000000000001';
const L2 = 'aa000000-0000-4000-8000-000000000002';
const dec = (v: string) => ({ toFixed: (n: number) => Number(v).toFixed(n) });

const filaReceta = (cambios: Record<string, unknown> = {}) => ({
  id: RECETA,
  clinicaId: CLINICA,
  codigo: 'RX-000045',
  sedeEmisionId: SEDE,
  atencionId: 'a1f9c7d2-3b4e-4f5a-8c6d-7e8f9a0b1c2d',
  mascotaId: '9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d',
  mascotaNombre: 'Luna',
  especieCodigo: 'CANINO',
  tutorId: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
  tutorNombre: 'Ana Pérez',
  tutorTipoDocumento: 'CC',
  tutorNumeroDocumento: '1082345678',
  veterinarioNombre: 'Dra. Laura',
  tarjetaProfesional: 'MV-1',
  emitidaEn: new Date('2026-12-02T04:40:00Z'),
  venceEn: new Date('2026-12-31T00:00:00Z'),
  recibidaEn: new Date('2026-12-02T04:41:00Z'),
  estado: 'PARCIAL',
  items: [
    {
      id: I2,
      itemId: M2,
      recetaId: RECETA,
      clinicaId: CLINICA,
      orden: 2,
      productoId: null,
      descripcion: 'Externo',
      unidad: 'CAJA',
      indicaciones: 'x',
      seCompraAfuera: true,
      cantidadPrescrita: dec('2'),
      cantidadDispensada: dec('0'),
      cantidadPendiente: dec('2'),
    },
    {
      id: I1,
      itemId: M1,
      recetaId: RECETA,
      clinicaId: CLINICA,
      orden: 1,
      productoId: P1,
      descripcion: 'Amoxicilina',
      unidad: 'TABLETA',
      indicaciones: 'x',
      seCompraAfuera: false,
      cantidadPrescrita: dec('14'),
      cantidadDispensada: dec('10'),
      cantidadPendiente: dec('4'),
    },
  ],
  ...cambios,
});

describe('PrismaRecetaParaDispensarRepository (M4-009)', () => {
  it('bloquear: toma la fila con FOR UPDATE por clínica y receta y después lee con la clínica en el filtro', async () => {
    const orden: string[] = [];
    const $queryRaw = jest.fn().mockImplementation(async (...args: unknown[]) => {
      orden.push('candado');
      const sql = (args[0] as string[]).join('?');
      expect(sql).toContain('FOR UPDATE');
      expect(sql).toContain('clinica_id');
      expect(args.slice(1)).toEqual([CLINICA, RECETA]);
      return [{ id: RECETA }];
    });
    const findFirst = jest.fn().mockImplementation(async () => {
      orden.push('lectura');
      return filaReceta();
    });
    const repo = new PrismaRecetaParaDispensarRepository({} as never);
    const receta = await repo.bloquear.call(Object.assign(repo, {}), CLINICA, RECETA, {
      $queryRaw,
      recetaPorDispensar: { findFirst },
    } as never);
    expect(orden).toEqual(['candado', 'lectura']);
    expect(findFirst).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, id: RECETA },
      include: { items: true },
    });
    expect(receta!.estado).toBe('PARCIAL');
    expect(receta!.venceEn).toBe('2026-12-31');
    expect(receta!.items.map((i) => [i.itemId, i.cantidadPendiente, i.cantidadDispensada])).toEqual(
      [
        [M1, '4.00', '10.00'],
        [M2, '2.00', '0.00'],
      ],
    );
  });

  it('bloquear: sin fila devuelve null y no lee', async () => {
    const findFirst = jest.fn();
    const repo = new PrismaRecetaParaDispensarRepository({} as never);
    expect(
      await repo.bloquear(CLINICA, RECETA, {
        $queryRaw: jest.fn().mockResolvedValue([]),
        recetaPorDispensar: { findFirst },
      } as never),
    ).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('buscar: lee por clínica y receta; inexistente es null', async () => {
    const findFirst = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(filaReceta());
    const repo = new PrismaRecetaParaDispensarRepository({
      recetaPorDispensar: { findFirst },
    } as never);
    expect(await repo.buscar(CLINICA, RECETA)).toBeNull();
    expect((await repo.buscar(CLINICA, RECETA))!.id).toBe(RECETA);
    expect(findFirst.mock.calls[0][0].where).toEqual({ clinicaId: CLINICA, id: RECETA });
  });

  it('registrarEntrega: suma lo dispensado y resta lo pendiente por ítem y clínica, y fija el estado', async () => {
    const updateItem = jest.fn().mockResolvedValue({ count: 1 });
    const updateReceta = jest.fn().mockResolvedValue({ count: 1 });
    const repo = new PrismaRecetaParaDispensarRepository({} as never);
    await repo.registrarEntrega(CLINICA, RECETA, [{ itemId: I1, cantidad: '4.00' }], 'DISPENSADA', {
      recetaItemPorDispensar: { updateMany: updateItem },
      recetaPorDispensar: { updateMany: updateReceta },
    } as never);
    expect(updateItem).toHaveBeenCalledWith({
      where: { id: I1, clinicaId: CLINICA, recetaId: RECETA },
      data: { cantidadDispensada: { increment: '4.00' }, cantidadPendiente: { decrement: '4.00' } },
    });
    expect(updateReceta).toHaveBeenCalledWith({
      where: { id: RECETA, clinicaId: CLINICA },
      data: { estado: 'DISPENSADA' },
    });
  });

  it('registrarEntrega: si el ítem o la receta no son de la clínica (0 filas) falla y no sigue', async () => {
    const repo = new PrismaRecetaParaDispensarRepository({} as never);
    const updateReceta = jest.fn();
    await expect(
      repo.registrarEntrega(CLINICA, RECETA, [{ itemId: I1, cantidad: '1.00' }], 'PARCIAL', {
        recetaItemPorDispensar: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
        recetaPorDispensar: { updateMany: updateReceta },
      } as never),
    ).rejects.toThrow();
    expect(updateReceta).not.toHaveBeenCalled();
    await expect(
      repo.registrarEntrega(CLINICA, RECETA, [], 'PARCIAL', {
        recetaItemPorDispensar: { updateMany: jest.fn() },
        recetaPorDispensar: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      } as never),
    ).rejects.toThrow();
  });

  it('listar: filtra por clínica, estados «Pendiente» y «Parcial», no vencidas y búsqueda; cuenta ítems', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        ...filaReceta(),
        items: filaReceta().items.map((i) => ({
          seCompraAfuera: i.seCompraAfuera,
          cantidadPendiente: i.cantidadPendiente,
        })),
      },
    ]);
    const count = jest.fn().mockResolvedValue(1);
    const repo = new PrismaRecetaParaDispensarRepository({
      recetaPorDispensar: { findMany, count },
    } as never);
    const pagina = await repo.listar(
      CLINICA,
      { q: 'luna', noVencidasAl: '2026-12-04' },
      { pagina: 2, tamanoPagina: 5 },
    );
    const { where, skip, take, orderBy } = findMany.mock.calls[0][0];
    expect(where.clinicaId).toBe(CLINICA);
    expect(where.estado).toEqual({ in: ['PENDIENTE', 'PARCIAL'] });
    expect(where.venceEn).toEqual({ gte: new Date('2026-12-04T00:00:00.000Z') });
    expect(where.OR).toHaveLength(3);
    expect([skip, take]).toEqual([5, 5]);
    expect(orderBy[0]).toEqual({ venceEn: 'asc' });
    expect(count).toHaveBeenCalledWith({ where });
    expect(pagina.total).toBe(1);
    expect(pagina.items[0]).toMatchObject({
      itemsPorDispensar: 1,
      itemsCompraAfuera: 1,
      venceEn: '2026-12-31',
    });
    await repo.listar(
      CLINICA,
      { estado: 'PARCIAL', noVencidasAl: '2026-12-04' },
      { pagina: 1, tamanoPagina: 20 },
    );
    expect(findMany.mock.calls[1][0].where.estado).toBe('PARCIAL');
    expect(findMany.mock.calls[1][0].where.OR).toBeUndefined();
  });
});

describe('PrismaDispensacionRepository y PrismaDispensacionItemRepository (M4-009)', () => {
  const linea = (loteId: string, codigoLote: string) =>
    new LineaDispensada({
      id: `bb900000-0000-4000-8000-0000000000${loteId.slice(-2)}`,
      clinicaId: CLINICA,
      dispensacionId: D1,
      itemId: I1,
      productoId: P1,
      loteId,
      codigoLote,
      cantidad: '6.00',
      precioBase: '1200.00',
      categoriaImpuesto: 'EXCLUIDO',
      nombre: 'Amoxicilina',
      unidad: 'TABLETA',
    });

  it('crea la dispensación con su clínica, sede, receta, fecha y usuario', async () => {
    const create = jest.fn().mockResolvedValue({});
    const d = new Dispensacion({
      id: D1,
      clinicaId: CLINICA,
      sedeId: SEDE,
      recetaId: RECETA,
      dispensadaEn: new Date('2026-12-04T15:30:00Z'),
      dispensadaPor: U1,
      lineas: [linea(L1, 'A')],
    });
    await new PrismaDispensacionRepository({} as never).crear(d, {
      dispensacion: { create },
    } as never);
    expect(create).toHaveBeenCalledWith({
      data: {
        id: D1,
        clinicaId: CLINICA,
        sedeId: SEDE,
        recetaId: RECETA,
        dispensadaEn: new Date('2026-12-04T15:30:00Z'),
        dispensadaPor: U1,
      },
    });
  });

  it('crea las líneas con clínica, lote, cantidad y precio como texto; sin líneas no toca la base', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 2 });
    const repo = new PrismaDispensacionItemRepository({} as never);
    await repo.crear([linea(L1, 'A'), linea(L2, 'SIN-LOTE')], {
      dispensacionItem: { createMany },
    } as never);
    const data = createMany.mock.calls[0][0].data;
    expect(data).toHaveLength(2);
    expect(data[0]).toMatchObject({
      clinicaId: CLINICA,
      dispensacionId: D1,
      itemId: I1,
      productoId: P1,
      loteId: L1,
      codigoLote: 'A',
      cantidad: '6.00',
      precioBase: '1200.00',
      categoriaImpuesto: 'EXCLUIDO',
    });
    await repo.crear([], { dispensacionItem: { createMany } } as never);
    expect(createMany).toHaveBeenCalledTimes(1);
  });
});

describe('DispensacionEventosOutbox (M4-009)', () => {
  it('arma el sobre con la fábrica y lo escribe en el outbox de la misma transacción', async () => {
    const sobre = { tipoEvento: 'PRODUCTOS_DISPENSADOS' } as never;
    const crear = jest.fn().mockReturnValue(sobre);
    const agregar = jest.fn().mockResolvedValue(undefined);
    const adaptador = new DispensacionEventosOutbox({ crear } as never, { agregar } as never);
    const datos = { dispensacionId: D1 } as never;
    const ocurridoEn = new Date('2026-12-04T15:30:00Z');
    await adaptador.productosDispensados(datos, ocurridoEn, TX);
    expect(crear).toHaveBeenCalledWith('PRODUCTOS_DISPENSADOS', datos, { ocurridoEn });
    expect(agregar).toHaveBeenCalledWith(sobre, TX);
  });
});
