// Feature M0-002
// NIT normalizado (caso límite 1): sin puntos, espacios ni el guion del dígito de verificación,
// así «900.123.456-7» y «9001234567» son el mismo NIT al comparar.
import { DatosInvalidosError } from '../../errors/error-dominio';

const LONGITUD_MAXIMA = 20;

export class Nit {
  private constructor(readonly valor: string) {}

  static normalizar(texto: string): string {
    return texto.replace(/[\s.-]/g, '');
  }

  /** Lanza `DATOS_INVALIDOS` (campo `nit`) si lo normalizado no son solo dígitos. */
  static desde(texto: string): Nit {
    const valor = Nit.normalizar(texto);
    if (!/^\d+$/.test(valor) || valor.length > LONGITUD_MAXIMA) {
      throw new DatosInvalidosError([
        {
          campo: 'nit',
          problema: `El NIT debe tener solo dígitos (hasta ${LONGITUD_MAXIMA}); se aceptan puntos, espacios y el guion del dígito de verificación`,
        },
      ]);
    }
    return new Nit(valor);
  }
}
