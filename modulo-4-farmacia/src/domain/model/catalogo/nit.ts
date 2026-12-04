// Feature M4-001
// NIT colombiano con su dígito de verificación (FR-002): el número se guarda sin puntos ni espacios
// y el dígito aparte (caso límite 2 de la spec). El dígito se calcula con el algoritmo de la DIAN
// (módulo 11, pesos 3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71 de derecha a
// izquierda): el mismo de M3-001, escrito aquí porque cada módulo tiene su propio código.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { NitInvalidoError } from '../../errors/nit-invalido.error';

const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
const PATRON_NIT = /^\d{5,15}$/;
const PATRON_DIGITO = /^\d$/;

/** Quita los puntos y los espacios con que se suele escribir un NIT («900.123.456»). */
export function normalizarNit(texto: string): string {
  return texto.replace(/[\s.]/g, '');
}

/** Dígito de verificación de un NIT ya normalizado (solo dígitos, de 1 a 15). */
export function calcularDigitoDeVerificacion(nit: string): string {
  let suma = 0;
  for (let i = 0; i < nit.length; i += 1) {
    suma += Number(nit[nit.length - 1 - i]) * PESOS[i];
  }
  const residuo = suma % 11;
  return String(residuo > 1 ? 11 - residuo : residuo);
}

export class Nit {
  private constructor(
    readonly numero: string,
    readonly digitoVerificacion: string,
  ) {}

  /** Las faltas de dato (campo ausente o que no es texto): `DATOS_INVALIDOS` con el campo. */
  static problemasDeCompletitud(nit: unknown, digito: unknown): DetalleError[] {
    const problemas: DetalleError[] = [];
    if (typeof nit !== 'string' || normalizarNit(nit) === '') {
      problemas.push({ campo: 'nit', problema: 'El NIT es obligatorio' });
    }
    if (typeof digito !== 'string' || digito.trim() === '') {
      problemas.push({
        campo: 'digitoVerificacion',
        problema: 'El dígito de verificación es obligatorio',
      });
    }
    return problemas;
  }

  /**
   * `DATOS_INVALIDOS` si falta alguno de los dos; `NIT_INVALIDO` si el número no son de 5 a 15
   * dígitos, el dígito no es un solo dígito o no coincide con el calculado.
   */
  static de(nit: unknown, digito: unknown): Nit {
    const faltas = Nit.problemasDeCompletitud(nit, digito);
    if (faltas.length > 0) throw new DatosInvalidosError(faltas);
    return Nit.validar(nit as string, digito as string);
  }

  /** Igual que `de`, para datos ya completos (el dominio junta antes todas las faltas). */
  static validar(nit: string, digito: string): Nit {
    const numero = normalizarNit(nit);
    const dv = digito.trim();
    if (!PATRON_NIT.test(numero) || !PATRON_DIGITO.test(dv)) throw new NitInvalidoError();
    if (calcularDigitoDeVerificacion(numero) !== dv) throw new NitInvalidoError();
    return new Nit(numero, dv);
  }

  /** Rehidrata un NIT ya guardado (viene de la base: no se vuelve a validar). */
  static desdeGuardado(numero: string, digito: string): Nit {
    return new Nit(numero, digito);
  }

  /** `900123456-7`: para mostrarlo. */
  get conGuion(): string {
    return `${this.numero}-${this.digitoVerificacion}`;
  }
}
