// Feature M1-009
// Examen físico de una atención (FR-003, caso límite de rangos): signos vitales y hallazgos con sus
// rangos válidos. Todo es opcional (el veterinario anota lo que examinó). Los decimales viajan como
// texto (`"38.5"`), nunca por `number`; las frecuencias y la condición corporal son enteros.
// Rangos de la spec: temperatura 30 a 45 °C, frecuencia cardíaca 20 a 300, frecuencia respiratoria
// 5 a 150, condición corporal 1 a 9, peso 0,01 a 999,99 kg. Los de TLLC (0 a 60 s) e hidratación
// (0 a 100 %) no vienen en la spec: son decisiones de implementación por confirmar. Inmutable.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';

export const PESO_MINIMO_EXAMEN_KG = '0.01';
export const PESO_MAXIMO_EXAMEN_KG = '999.99';
export const TEMPERATURA_MINIMA_C = '30';
export const TEMPERATURA_MAXIMA_C = '45';
export const FRECUENCIA_CARDIACA_MINIMA = 20;
export const FRECUENCIA_CARDIACA_MAXIMA = 300;
export const FRECUENCIA_RESPIRATORIA_MINIMA = 5;
export const FRECUENCIA_RESPIRATORIA_MAXIMA = 150;
export const CONDICION_CORPORAL_MINIMA = 1;
export const CONDICION_CORPORAL_MAXIMA = 9;
export const TLLC_MAXIMO_SEG = '60';
export const HIDRATACION_MAXIMA_PCT = 100;
export const LARGO_MAXIMO_HALLAZGO = 200;

/** Lo que el veterinario escribe del examen. Todo llega sin validar. */
export interface EntradaDeExamenFisico {
  pesoKg?: unknown;
  temperaturaC?: unknown;
  frecuenciaCardiaca?: unknown;
  frecuenciaRespiratoria?: unknown;
  mucosas?: unknown;
  tllcSeg?: unknown;
  condicionCorporal?: unknown;
  hidratacionPct?: unknown;
  estadoMental?: unknown;
}

export interface DatosExamenFisico {
  /** Texto decimal con 2 decimales (`"12.40"`). */
  pesoKg: string | null;
  /** Texto decimal con 1 decimal (`"38.5"`). */
  temperaturaC: string | null;
  frecuenciaCardiaca: number | null;
  frecuenciaRespiratoria: number | null;
  mucosas: string | null;
  /** Tiempo de llenado capilar en segundos, texto decimal con 1 decimal. */
  tllcSeg: string | null;
  condicionCorporal: number | null;
  hidratacionPct: number | null;
  estadoMental: string | null;
}

const CAMPOS_DE_EXAMEN = [
  'pesoKg',
  'temperaturaC',
  'frecuenciaCardiaca',
  'frecuenciaRespiratoria',
  'mucosas',
  'tllcSeg',
  'condicionCorporal',
  'hidratacionPct',
  'estadoMental',
] as const;

const ausente = (valor: unknown): boolean => valor === undefined || valor === null || valor === '';

function enteroEnRango(
  valor: unknown,
  campo: string,
  minimo: number,
  maximo: number,
  problemas: DetalleError[],
): number | null {
  if (ausente(valor)) return null;
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < minimo || valor > maximo) {
    problemas.push({ campo, problema: `Debe ser un entero entre ${minimo} y ${maximo}` });
    return null;
  }
  return valor;
}

function decimalEnRango(
  valor: unknown,
  campo: string,
  decimales: number,
  minimo: string,
  maximo: string,
  permitirCero: boolean,
  problemas: DetalleError[],
): string | null {
  if (ausente(valor)) return null;
  if (!esDecimalTexto(valor, { maxDecimales: decimales, permitirCero, minimo, maximo })) {
    problemas.push({
      campo,
      problema: `Debe ser un texto decimal entre ${minimo} y ${maximo}, con hasta ${decimales} decimales`,
    });
    return null;
  }
  return formatearDecimal(valor, decimales);
}

function texto(valor: unknown, campo: string, problemas: DetalleError[]): string | null {
  if (ausente(valor)) return null;
  if (typeof valor !== 'string') {
    problemas.push({ campo, problema: 'Debe ser texto' });
    return null;
  }
  const limpio = valor.trim();
  if (limpio === '') return null;
  if (limpio.length > LARGO_MAXIMO_HALLAZGO) {
    problemas.push({ campo, problema: `Máximo ${LARGO_MAXIMO_HALLAZGO} caracteres` });
  }
  return limpio;
}

export class ExamenFisico {
  readonly pesoKg: string | null;
  readonly temperaturaC: string | null;
  readonly frecuenciaCardiaca: number | null;
  readonly frecuenciaRespiratoria: number | null;
  readonly mucosas: string | null;
  readonly tllcSeg: string | null;
  readonly condicionCorporal: number | null;
  readonly hidratacionPct: number | null;
  readonly estadoMental: string | null;

  /** Rehidrata un examen ya guardado (viene de la base: no se vuelve a validar). */
  constructor(datos: DatosExamenFisico) {
    this.pesoKg = datos.pesoKg;
    this.temperaturaC = datos.temperaturaC;
    this.frecuenciaCardiaca = datos.frecuenciaCardiaca;
    this.frecuenciaRespiratoria = datos.frecuenciaRespiratoria;
    this.mucosas = datos.mucosas;
    this.tllcSeg = datos.tllcSeg;
    this.condicionCorporal = datos.condicionCorporal;
    this.hidratacionPct = datos.hidratacionPct;
    this.estadoMental = datos.estadoMental;
  }

  /**
   * Valida el examen escrito por el veterinario (rangos de la spec). Junta todos los problemas en
   * un `DATOS_INVALIDOS`. Un examen sin ningún dato es `null` (no hay examen).
   */
  static desde(entrada: unknown, prefijo = 'examenFisico'): ExamenFisico | null {
    if (entrada === undefined || entrada === null) return null;
    if (typeof entrada !== 'object' || Array.isArray(entrada)) {
      throw new DatosInvalidosError([{ campo: prefijo, problema: 'Debe ser un objeto' }]);
    }
    const e = entrada as Record<string, unknown>;
    const problemas: DetalleError[] = [];
    for (const clave of Object.keys(e)) {
      if (!(CAMPOS_DE_EXAMEN as readonly string[]).includes(clave)) {
        problemas.push({ campo: `${prefijo}.${clave}`, problema: 'Campo desconocido' });
      }
    }
    const en = (campo: string) => `${prefijo}.${campo}`;
    const datos: DatosExamenFisico = {
      pesoKg: decimalEnRango(
        e.pesoKg,
        en('pesoKg'),
        2,
        PESO_MINIMO_EXAMEN_KG,
        PESO_MAXIMO_EXAMEN_KG,
        false,
        problemas,
      ),
      temperaturaC: decimalEnRango(
        e.temperaturaC,
        en('temperaturaC'),
        1,
        TEMPERATURA_MINIMA_C,
        TEMPERATURA_MAXIMA_C,
        true,
        problemas,
      ),
      frecuenciaCardiaca: enteroEnRango(
        e.frecuenciaCardiaca,
        en('frecuenciaCardiaca'),
        FRECUENCIA_CARDIACA_MINIMA,
        FRECUENCIA_CARDIACA_MAXIMA,
        problemas,
      ),
      frecuenciaRespiratoria: enteroEnRango(
        e.frecuenciaRespiratoria,
        en('frecuenciaRespiratoria'),
        FRECUENCIA_RESPIRATORIA_MINIMA,
        FRECUENCIA_RESPIRATORIA_MAXIMA,
        problemas,
      ),
      mucosas: texto(e.mucosas, en('mucosas'), problemas),
      tllcSeg: decimalEnRango(e.tllcSeg, en('tllcSeg'), 1, '0', TLLC_MAXIMO_SEG, true, problemas),
      condicionCorporal: enteroEnRango(
        e.condicionCorporal,
        en('condicionCorporal'),
        CONDICION_CORPORAL_MINIMA,
        CONDICION_CORPORAL_MAXIMA,
        problemas,
      ),
      hidratacionPct: enteroEnRango(
        e.hidratacionPct,
        en('hidratacionPct'),
        0,
        HIDRATACION_MAXIMA_PCT,
        problemas,
      ),
      estadoMental: texto(e.estadoMental, en('estadoMental'), problemas),
    };
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);
    const examen = new ExamenFisico(datos);
    return examen.vacio ? null : examen;
  }

  /** No trae ningún dato. */
  get vacio(): boolean {
    return CAMPOS_DE_EXAMEN.every((campo) => this[campo] === null);
  }

  datos(): DatosExamenFisico {
    return {
      pesoKg: this.pesoKg,
      temperaturaC: this.temperaturaC,
      frecuenciaCardiaca: this.frecuenciaCardiaca,
      frecuenciaRespiratoria: this.frecuenciaRespiratoria,
      mucosas: this.mucosas,
      tllcSeg: this.tllcSeg,
      condicionCorporal: this.condicionCorporal,
      hidratacionPct: this.hidratacionPct,
      estadoMental: this.estadoMental,
    };
  }
}
