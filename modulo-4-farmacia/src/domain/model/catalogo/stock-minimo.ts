// Feature M4-002
// Stock mínimo de un producto en una sede: umbral de alerta (M4-011) y base de las órdenes sugeridas
// (M4-012). Cantidad decimal exacta >= 0 con hasta 2 decimales, como texto.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';

export const MAXIMO_STOCK_MINIMO = '9999999999.99';
const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class StockMinimo {
  private constructor(
    readonly sedeId: string,
    /** Texto decimal con 2 decimales (`"50.00"`). */
    readonly stockMinimo: string,
  ) {}

  static desdeGuardado(sedeId: string, stockMinimo: string): StockMinimo {
    return new StockMinimo(sedeId, formatearDecimal(stockMinimo, 2));
  }

  /**
   * Valida la lista que llega por HTTP: no vacía, cada sede con un uuid sin repetir y cada mínimo
   * un decimal >= 0 con máximo 2 decimales. Junta todas las faltas en un `DATOS_INVALIDOS`.
   */
  static listaDe(entrada: unknown): StockMinimo[] {
    const problemas: DetalleError[] = [];
    if (!Array.isArray(entrada) || entrada.length === 0) {
      throw new DatosInvalidosError([
        { campo: 'items', problema: 'Envíe al menos una sede con su stock mínimo' },
      ]);
    }
    const vistas = new Set<string>();
    const lista: StockMinimo[] = [];
    entrada.forEach((item: unknown, i) => {
      const dato = (typeof item === 'object' && item !== null ? item : {}) as Record<
        string,
        unknown
      >;
      const sedeOk = typeof dato.sedeId === 'string' && PATRON_UUID.test(dato.sedeId);
      if (!sedeOk) {
        problemas.push({
          campo: `items[${i}].sedeId`,
          problema: 'Debe ser un identificador de sede',
        });
      } else if (vistas.has((dato.sedeId as string).toLowerCase())) {
        problemas.push({ campo: `items[${i}].sedeId`, problema: 'La sede está repetida' });
      }
      const minimoOk = esDecimalTexto(dato.stockMinimo, {
        maxDecimales: 2,
        maximo: MAXIMO_STOCK_MINIMO,
      });
      if (!minimoOk) {
        problemas.push({
          campo: `items[${i}].stockMinimo`,
          problema: 'Debe ser un decimal como texto, mayor o igual que 0, con máximo 2 decimales',
        });
      }
      if (sedeOk && minimoOk) {
        vistas.add((dato.sedeId as string).toLowerCase());
        lista.push(
          StockMinimo.desdeGuardado(
            (dato.sedeId as string).toLowerCase(),
            dato.stockMinimo as string,
          ),
        );
      }
    });
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);
    return lista;
  }
}
