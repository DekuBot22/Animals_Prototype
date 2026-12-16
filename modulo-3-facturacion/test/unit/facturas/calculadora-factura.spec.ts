// Feature M3-010
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import type { CategoriaImpuesto } from '../../../src/domain/model/configuracion/tarifa-impuesto';
import {
  CalculadoraFactura,
  PROBLEMA_IMPORTE_EXCEDIDO,
  type CargoParaCalculo,
} from '../../../src/domain/model/facturas/calculadora-factura';
import { aDecimal } from '../../../src/domain/model/shared/decimal-texto';

const PORCENTAJES: Record<CategoriaImpuesto, string> = {
  GENERAL: '19',
  REDUCIDA: '5',
  EXENTO: '0',
  EXCLUIDO: '0',
};
const porcentajeDe = (categoria: CategoriaImpuesto) => aDecimal(PORCENTAJES[categoria]);
const cargo = (parcial: Partial<CargoParaCalculo> = {}): CargoParaCalculo => ({
  cargoId: '00000000-0000-4000-8000-000000000001',
  descripcion: 'Consulta general',
  cantidad: '1.00',
  precioUnitario: '60000.00',
  recargoTipo: null,
  recargoPorcentaje: null,
  recargoValor: null,
  categoriaImpuesto: 'GENERAL',
  ...parcial,
});

describe('CalculadoraFactura', () => {
  it('Factura: 60.000 GENERAL al 19 % y 18.000 EXCLUIDO dan impuesto 11.400 y total 89.400', () => {
    const { lineas, totales } = CalculadoraFactura.calcular(
      [
        cargo(),
        cargo({
          cargoId: '00000000-0000-4000-8000-000000000002',
          descripcion: 'Antipulgas',
          precioUnitario: '18000.00',
          categoriaImpuesto: 'EXCLUIDO',
        }),
      ],
      porcentajeDe,
    );
    expect(totales).toEqual({
      subtotal: '78000.00',
      totalRecargos: '0.00',
      totalImpuestos: '11400.00',
      total: '89400.00',
    });
    expect(lineas[0]).toMatchObject({
      baseGravable: '60000.00',
      porcentajeImpuesto: '19.00',
      valorImpuesto: '11400.00',
      totalLinea: '71400.00',
    });
    expect(lineas[1]).toMatchObject({
      baseGravable: '18000.00',
      porcentajeImpuesto: '0.00',
      valorImpuesto: '0.00',
      totalLinea: '18000.00',
    });
  });

  it('T034 y SC-002: redondea half-up por línea y el total es la suma de las líneas', () => {
    // Cada línea: 0.10 × 5 % = 0.005, que sube a 0.01. Sobre la suma sería 0.30 × 5 % = 0.015.
    const lineas = ['1', '2', '3'].map((n) =>
      cargo({
        cargoId: `00000000-0000-4000-8000-00000000000${n}`,
        precioUnitario: '0.10',
        categoriaImpuesto: 'REDUCIDA',
      }),
    );
    const { lineas: calculadas, totales } = CalculadoraFactura.calcular(lineas, porcentajeDe);
    expect(calculadas.map((l) => l.valorImpuesto)).toEqual(['0.01', '0.01', '0.01']);
    expect(totales.totalImpuestos).toBe('0.03');
    // El impuesto de la suma redondeado sería otro: por eso el cálculo es por línea.
    expect(aDecimal('0.30').times('5').div(100).toFixed(2)).toBe('0.02');
    expect(totales.total).toBe('0.33');
    const suma = calculadas.reduce((acumulado, l) => acumulado.plus(l.totalLinea), aDecimal('0'));
    expect(suma.toFixed(2)).toBe(totales.total);
  });

  it('redondea el producto precio × cantidad a 2 decimales (half-up)', () => {
    const { lineas } = CalculadoraFactura.calcular(
      [cargo({ precioUnitario: '0.15', cantidad: '0.30', categoriaImpuesto: 'EXENTO' })],
      porcentajeDe,
    );
    // 0.15 × 0.30 = 0.045 sube a 0.05 (no a 0.04).
    expect(lineas[0].baseGravable).toBe('0.05');
  });

  it('suma el recargo del cargo a la base y lo cuenta en los totales', () => {
    const { lineas, totales } = CalculadoraFactura.calcular(
      [
        cargo({
          precioUnitario: '95000.00',
          recargoTipo: 'NOCTURNO',
          recargoPorcentaje: '30.00',
          recargoValor: '28500.00',
        }),
      ],
      porcentajeDe,
    );
    expect(lineas[0]).toMatchObject({
      recargoTipo: 'NOCTURNO',
      recargoValor: '28500.00',
      baseGravable: '123500.00',
      valorImpuesto: '23465.00',
      totalLinea: '146965.00',
    });
    expect(totales).toEqual({
      subtotal: '95000.00',
      totalRecargos: '28500.00',
      totalImpuestos: '23465.00',
      total: '146965.00',
    });
  });

  it('multiplica por la cantidad', () => {
    const { totales } = CalculadoraFactura.calcular(
      [cargo({ cantidad: '2.50', precioUnitario: '1000.00', categoriaImpuesto: 'REDUCIDA' })],
      porcentajeDe,
    );
    expect(totales).toMatchObject({ subtotal: '2500.00', totalImpuestos: '125.00' });
  });

  describe('tope del importe', () => {
    const rechazo = (cargos: CargoParaCalculo[]) => {
      try {
        CalculadoraFactura.calcular(cargos, porcentajeDe);
      } catch (error) {
        return error;
      }
      return null;
    };

    it('acepta el máximo exacto de 9999999999.99', () => {
      const { totales } = CalculadoraFactura.calcular(
        [cargo({ precioUnitario: '9999999999.99', categoriaImpuesto: 'EXENTO' })],
        porcentajeDe,
      );
      expect(totales.total).toBe('9999999999.99');
    });

    it.each([
      [
        'base con recargo',
        [
          cargo({
            precioUnitario: '9999999999.99',
            recargoValor: '0.01',
            categoriaImpuesto: 'EXENTO',
          }),
        ],
      ],
      [
        'línea con impuesto',
        [cargo({ precioUnitario: '9999999999.99', categoriaImpuesto: 'GENERAL' })],
      ],
      [
        'precio por cantidad',
        [cargo({ precioUnitario: '9999999999.99', cantidad: '2.00', categoriaImpuesto: 'EXENTO' })],
      ],
      [
        'suma de varias líneas',
        [
          cargo({ precioUnitario: '6000000000.00', categoriaImpuesto: 'EXENTO' }),
          cargo({ precioUnitario: '6000000000.00', categoriaImpuesto: 'EXENTO' }),
        ],
      ],
    ])('rechaza %s con DATOS_INVALIDOS sobre cargoIds', (_nombre, cargos) => {
      const error = rechazo(cargos);
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect((error as DatosInvalidosError).detalles).toEqual([
        { campo: 'cargoIds', problema: PROBLEMA_IMPORTE_EXCEDIDO },
      ]);
      expect((error as DatosInvalidosError).http).toBe(400);
    });
  });
});
