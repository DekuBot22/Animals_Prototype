// Feature M2-002
import { TarifaInvalidaError } from '../../errors/jaulas.error';
import { esDecimalTexto, formatearImporte } from '../shared/decimal-texto';

export class TarifaNoche {
  private constructor(readonly valor: string) {}

  static desde(valor: unknown): TarifaNoche {
    if (!esDecimalTexto(valor, { maxDecimales: 2, maximo: '9999999999.99' })) {
      throw new TarifaInvalidaError();
    }
    return new TarifaNoche(formatearImporte(valor));
  }
}
