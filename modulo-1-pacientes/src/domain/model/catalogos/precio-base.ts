// Feature M1-002
// Importe de un servicio (FR-002, NFR-002): texto decimal >= 0 con máximo 2 decimales, comparado y
// calculado con decimal.js; nunca `number`. Se guarda y se devuelve siempre con 2 decimales
// ("60000.00"). Inmutable.
import { PrecioInvalidoError } from '../../errors/precio-invalido.error';
import { aDecimal, esDecimalTexto, formatearImporte } from '../shared/decimal-texto';

/** Lo que cabe en `numeric(12,2)`. */
export const PRECIO_MAXIMO = '9999999999.99';

export class PrecioBase {
  private constructor(readonly valor: string) {}

  /** Lanza `PRECIO_INVALIDO` si no es un texto decimal >= 0, de máximo 2 decimales y dentro del rango. */
  static de(entrada: unknown, campo = 'precioBase'): PrecioBase {
    if (!esDecimalTexto(entrada, { maxDecimales: 2, maximo: PRECIO_MAXIMO })) {
      throw new PrecioInvalidoError(campo);
    }
    return new PrecioBase(formatearImporte(entrada));
  }

  igual(otro: PrecioBase): boolean {
    return aDecimal(this.valor).eq(aDecimal(otro.valor));
  }

  toString(): string {
    return this.valor;
  }
}
