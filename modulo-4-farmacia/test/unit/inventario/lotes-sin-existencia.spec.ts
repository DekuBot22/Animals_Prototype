// Feature M4-009
// Regla de los lotes «agotados o negativos» (S-M4-01 de M4-006, reutilizada por el detalle de la receta):
// vigentes, no técnicos, con existencia 0 o negativa, en orden FEFO.
import { Lote } from '../../../src/domain/model/inventario/lote';
import {
  consolidarProductoConExistencia,
  lotesSinExistencia,
} from '../../../src/domain/model/inventario/producto-con-existencia';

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

describe('M4-009 · lotesSinExistencia', () => {
  const lotes = [
    lote(1, 'VENC', '2026-12-03', '0'),
    lote(2, 'SIN-LOTE', null, '-5'),
    lote(3, 'NEG', '2027-02-01', '-2'),
    lote(4, 'CERO', '2027-01-01', '0'),
    lote(5, 'SALDO', '2027-01-01', '3'),
    lote(6, 'HOY', '2026-12-04', '0'),
  ];

  it('deja solo los vigentes (el que vence hoy sirve) con 0 o negativo, sin vencidos ni técnico, en FEFO', () => {
    expect(lotesSinExistencia(lotes, HOY).map((l) => l.codigoLote)).toEqual(['HOY', 'CERO', 'NEG']);
  });

  it('es la misma regla que usa S-M4-01: los lotes de la consulta terminan con estos', () => {
    const vista = consolidarProductoConExistencia({} as never, lotes, HOY).lotes;
    expect(vista.map((l) => l.codigoLote)).toEqual(['SALDO', 'HOY', 'CERO', 'NEG']);
  });
});
