// Feature M4-006
// Acceso a datos Prisma de los lotes de una sede con un cliente falso: filtro por clínica y sede en la
// consulta, una sola consulta para todos los productos, cantidades como texto, lotes en 0 y vencidos
// incluidos y ninguna escritura. Lo que necesita PostgreSQL real está en test/integration.
import { Prisma } from '@prisma/client';
import { PrismaLotesDeSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lotes-de-sede.repository';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const P1 = 'e0000000-0000-4000-8000-000000000001';
const P2 = 'e0000000-0000-4000-8000-000000000002';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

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

describe('PrismaLotesDeSedeRepository', () => {
  const crear = () => {
    const lote = {
      findMany: jest
        .fn()
        .mockResolvedValue([
          fila('aa000000-0000-4000-8000-000000000001', P1, '-3', '2027-01-31'),
          fila('aa000000-0000-4000-8000-000000000002', P1, '0', '2026-01-01'),
          fila('aa000000-0000-4000-8000-000000000003', P2, '5.5', null),
        ]),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      createMany: jest.fn(),
    };
    return { lote, repo: new PrismaLotesDeSedeRepository({ lote } as never) };
  };

  it('una sola consulta filtrada por clínica y sede para todos los productos, agrupa por producto y entrega las cantidades como texto (en 0, negativas y vencidas incluidas)', async () => {
    const t = crear();
    const r = await t.repo.listarDe(CLINICA, SEDE, [P1, P2]);
    expect(t.lote.findMany).toHaveBeenCalledTimes(1);
    expect(t.lote.findMany).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, sedeId: SEDE, productoId: { in: [P1, P2] } },
    });
    expect(r.get(P1)?.map((l) => l.cantidadDisponible)).toEqual(['-3.00', '0.00']);
    expect(r.get(P2)?.[0]).toMatchObject({
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      cantidadDisponible: '5.50',
    });
  });

  it('sin productos no consulta la base', async () => {
    const t = crear();
    expect((await t.repo.listarDe(CLINICA, SEDE, [])).size).toBe(0);
    expect(t.lote.findMany).not.toHaveBeenCalled();
  });

  it('BR-001: solo lee (ninguna escritura) y un fallo de la base no filtra datos de la consulta', async () => {
    const t = crear();
    await t.repo.listarDe(CLINICA, SEDE, [P1]);
    for (const m of ['create', 'update', 'updateMany', 'delete', 'createMany'] as const)
      expect(t.lote[m]).not.toHaveBeenCalled();
    t.lote.findMany.mockRejectedValueOnce(
      new Error('SELECT * FROM lote WHERE clinica_id = secreto'),
    );
    await expect(t.repo.listarDe(CLINICA, SEDE, [P1])).rejects.toThrow();
    await expect(
      (async () => {
        t.lote.findMany.mockRejectedValueOnce(
          new Error('SELECT * FROM lote WHERE clinica_id = secreto'),
        );
        await t.repo.listarDe(CLINICA, SEDE, [P1]);
      })(),
    ).rejects.not.toThrow(/secreto/);
  });
});
