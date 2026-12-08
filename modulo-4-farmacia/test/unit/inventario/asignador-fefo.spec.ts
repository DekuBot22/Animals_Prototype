// Feature M4-009
// `AsignadorFefo` (BR-001): reparte por vencimiento, excluye vencidos, el técnico y los lotes sin existencia.
import {
  AsignadorFefo,
  lotesOfrecibles,
} from '../../../src/domain/model/inventario/asignador-fefo';
import { Lote } from '../../../src/domain/model/inventario/lote';

const HOY = '2026-12-04';
const lote = (n: number, codigo: string, vence: string | null, cantidad: string) =>
  new Lote({
    id: `aa000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    clinicaId: 'c0000000-0000-4000-8000-00000000000a',
    sedeId: '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b01',
    productoId: 'ff66aa77-bb88-4c99-8d00-e3f4a5b6c7d8',
    codigoLote: codigo,
    fechaVencimiento: vence,
    cantidadDisponible: cantidad,
    esTecnico: vence === null,
    creadoEn: new Date('2026-01-01T00:00:00Z'),
  });

describe('M4-009 · AsignadorFefo', () => {
  it('reparte 14 entre un lote con 6 y otro con 20: 6 del que vence antes y 8 del otro', () => {
    const r = AsignadorFefo.asignar(
      [lote(2, 'B', '2027-09-30', '20'), lote(1, 'A', '2027-03-31', '6')],
      '14',
      HOY,
    );
    expect(r.sugeridos.map((s) => [s.codigoLote, s.cantidad, s.existencia])).toEqual([
      ['A', '6.00', '6.00'],
      ['B', '8.00', '20.00'],
    ]);
    expect(r.sinCubrir).toBe('0.00');
  });

  it('excluye vencidos, el técnico y lotes en cero o negativos; el que vence hoy todavía se ofrece', () => {
    const lotes = [
      lote(1, 'VENC', '2026-12-03', '50'),
      lote(2, 'SIN-LOTE', null, '50'),
      lote(3, 'CERO', '2027-01-01', '0'),
      lote(4, 'NEG', '2027-01-01', '-2'),
      lote(5, 'HOY', '2026-12-04', '3'),
    ];
    expect(lotesOfrecibles(lotes, HOY).map((l) => l.codigoLote)).toEqual(['HOY']);
    const r = AsignadorFefo.asignar(lotes, '5', HOY);
    expect(r.sugeridos).toHaveLength(1);
    expect(r.sinCubrir).toBe('2.00');
  });

  it('sin lotes ofrecibles, todo queda sin cubrir; con decimales exactos', () => {
    expect(AsignadorFefo.asignar([], '4.5', HOY)).toEqual({ sugeridos: [], sinCubrir: '4.50' });
    const r = AsignadorFefo.asignar(
      [lote(1, 'A', '2027-01-01', '0.10'), lote(2, 'B', '2027-02-01', '0.20')],
      '0.30',
      HOY,
    );
    expect(r.sugeridos.map((s) => s.cantidad)).toEqual(['0.10', '0.20']);
    expect(r.sinCubrir).toBe('0.00');
  });
});
