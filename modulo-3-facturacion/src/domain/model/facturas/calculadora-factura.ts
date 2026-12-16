// Feature M3-010
import { DatosInvalidosError } from '../../errors/error-dominio';
import { IMPORTE_MAXIMO_DE_LINEA } from '../cargos/cargo';
import type { TipoRecargo } from '../configuracion/regla-recargo';
import type { CategoriaImpuesto } from '../configuracion/tarifa-impuesto';
import { aDecimal, Decimales, formatearDecimal, formatearImporte } from '../shared/decimal-texto';
import type { LineaFactura, TotalesFactura } from './factura';

/** Lo que la calculadora necesita de un cargo (el recargo ya viene calculado en el cargo). */
export interface CargoParaCalculo {
  cargoId: string;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  recargoTipo: TipoRecargo | null;
  recargoPorcentaje: string | null;
  recargoValor: string | null;
  categoriaImpuesto: CategoriaImpuesto;
}

export interface ResultadoCalculo {
  lineas: LineaFactura[];
  totales: TotalesFactura;
}

export const PROBLEMA_IMPORTE_EXCEDIDO =
  'El total de la factura excede el importe máximo permitido.';

function importeExcedido(): DatosInvalidosError {
  return new DatosInvalidosError([{ campo: 'cargoIds', problema: PROBLEMA_IMPORTE_EXCEDIDO }]);
}

const redondear = (valor: Decimales): Decimales =>
  valor.toDecimalPlaces(2, Decimales.ROUND_HALF_UP);

/**
 * FR-003 y BR-002. Por línea y con redondeo half-up a 2 decimales:
 * bruto = precio × cantidad; base = bruto + recargo; impuesto = base × porcentaje / 100;
 * total de la línea = base + impuesto. Los totales de la factura son la suma de las líneas
 * (nunca se redondea una suma), así que SC-002 se cumple siempre.
 */
export class CalculadoraFactura {
  static calcular(
    cargos: readonly CargoParaCalculo[],
    porcentajeDe: (categoria: CategoriaImpuesto) => Decimales,
  ): ResultadoCalculo {
    const maximo = aDecimal(IMPORTE_MAXIMO_DE_LINEA);
    const verificar = (...importes: Decimales[]): void => {
      if (importes.some((importe) => importe.gt(maximo))) throw importeExcedido();
    };
    let subtotal = new Decimales(0);
    let totalRecargos = new Decimales(0);
    let totalImpuestos = new Decimales(0);
    let total = new Decimales(0);

    const lineas = cargos.map((cargo): LineaFactura => {
      const porcentaje = porcentajeDe(cargo.categoriaImpuesto);
      const bruto = redondear(aDecimal(cargo.precioUnitario).times(cargo.cantidad));
      const recargo = cargo.recargoValor === null ? new Decimales(0) : aDecimal(cargo.recargoValor);
      const base = bruto.plus(recargo);
      const impuesto = redondear(base.times(porcentaje).div(100));
      const totalLinea = base.plus(impuesto);
      verificar(bruto, base, impuesto, totalLinea);
      subtotal = subtotal.plus(bruto);
      totalRecargos = totalRecargos.plus(recargo);
      totalImpuestos = totalImpuestos.plus(impuesto);
      total = total.plus(totalLinea);
      return {
        cargoId: cargo.cargoId,
        descripcion: cargo.descripcion,
        cantidad: cargo.cantidad,
        precioUnitario: cargo.precioUnitario,
        recargoTipo: cargo.recargoTipo,
        recargoPorcentaje: cargo.recargoPorcentaje,
        recargoValor: cargo.recargoValor,
        baseGravable: formatearImporte(base),
        categoriaImpuesto: cargo.categoriaImpuesto,
        porcentajeImpuesto: formatearDecimal(porcentaje, 2),
        valorImpuesto: formatearImporte(impuesto),
        totalLinea: formatearImporte(totalLinea),
      };
    });
    verificar(subtotal, totalRecargos, totalImpuestos, total);
    return {
      lineas,
      totales: {
        subtotal: formatearImporte(subtotal),
        totalRecargos: formatearImporte(totalRecargos),
        totalImpuestos: formatearImporte(totalImpuestos),
        total: formatearImporte(total),
      },
    };
  }
}
