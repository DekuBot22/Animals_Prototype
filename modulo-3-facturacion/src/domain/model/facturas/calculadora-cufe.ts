// Feature M3-013
// Feature M3-014
import { createHash } from 'node:crypto';
import type { Ambiente } from '../configuracion/configuracion-fiscal';
import { aDecimal, formatearImporte } from '../shared/decimal-texto';
import type { TotalesFactura } from './factura';

interface DatosCufe extends TotalesFactura {
  numeroFiscal: string;
  /** Instante local con desplazamiento, sin fracciones de segundo. */
  emitidaEn: string;
  nit: string;
  numeroDocumento: string;
  claveTecnica: string;
  ambiente: Ambiente;
}
export class CalculadoraCufe {
  static calcular(datos: DatosCufe): string {
    const [fecha, hora] = datos.emitidaEn.split('T');
    const campos = [
      datos.numeroFiscal,
      fecha,
      hora,
      formatearImporte(aDecimal(datos.subtotal).plus(datos.totalRecargos)),
      '01',
      formatearImporte(datos.totalImpuestos),
      '04',
      '0.00',
      '03',
      '0.00',
      formatearImporte(datos.total),
      datos.nit,
      datos.numeroDocumento,
      datos.claveTecnica,
      datos.ambiente === 'PRODUCCION' ? '1' : '2',
    ];
    return createHash('sha384').update(campos.join('')).digest('hex');
  }

  /**
   * FR-005: el CUDE de una nota crédito usa la fórmula del CUFE con el número, la fecha y la hora
   * de la nota, los valores de la factura anulada, el documento de su adquiriente y el PIN del
   * software en lugar de la clave técnica.
   */
  static calcularCude(datos: Omit<DatosCufe, 'claveTecnica'> & { pinSoftware: string }): string {
    const { pinSoftware, ...resto } = datos;
    return CalculadoraCufe.calcular({ ...resto, claveTecnica: pinSoftware });
  }
}
