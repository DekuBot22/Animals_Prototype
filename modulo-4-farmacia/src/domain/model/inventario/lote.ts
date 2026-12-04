// Feature M4-003
// Lote: existencia de un producto en una sede con su vencimiento. El lote técnico `SIN-LOTE` recibe
// los productos que no manejan lote (no vence). La cantidad puede quedar negativa: son hechos físicos
// que no se rechazan; una entrada la compensa.
import { esFechaYmd } from '../shared/fechas';

export const CODIGO_LOTE_TECNICO = 'SIN-LOTE';
export const LARGO_MAXIMO_CODIGO_LOTE = 40;

const PATRON_CODIGO_LOTE = /^[A-Z0-9][A-Z0-9._/-]{0,39}$/;

/** Código de lote normalizado (sin espacios en los extremos, en mayúsculas) o `null` si no cumple. */
export function normalizarCodigoLote(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const codigo = valor.trim().toUpperCase();
  return PATRON_CODIGO_LOTE.test(codigo) ? codigo : null;
}

export interface DatosLote {
  id: string;
  clinicaId: string;
  sedeId: string;
  productoId: string;
  codigoLote: string;
  /** `YYYY-MM-DD`; nulo solo en el lote técnico. */
  fechaVencimiento: string | null;
  /** Texto decimal con 2 decimales; puede ser negativo. */
  cantidadDisponible: string;
  esTecnico: boolean;
  creadoEn: Date;
}

export class Lote {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly productoId: string;
  readonly codigoLote: string;
  readonly fechaVencimiento: string | null;
  readonly cantidadDisponible: string;
  readonly esTecnico: boolean;
  readonly creadoEn: Date;

  constructor(datos: DatosLote) {
    if (datos.esTecnico) {
      if (datos.codigoLote !== CODIGO_LOTE_TECNICO || datos.fechaVencimiento !== null) {
        throw new RangeError('El lote técnico se llama SIN-LOTE y no vence');
      }
    } else {
      if (datos.codigoLote === CODIGO_LOTE_TECNICO) {
        throw new RangeError('SIN-LOTE es el código del lote técnico');
      }
      if (datos.fechaVencimiento === null || !esFechaYmd(datos.fechaVencimiento)) {
        throw new RangeError('Un lote con código exige una fecha de vencimiento válida');
      }
    }
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.sedeId = datos.sedeId;
    this.productoId = datos.productoId;
    this.codigoLote = datos.codigoLote;
    this.fechaVencimiento = datos.fechaVencimiento;
    this.cantidadDisponible = datos.cantidadDisponible;
    this.esTecnico = datos.esTecnico;
    this.creadoEn = datos.creadoEn;
  }

  /** Lote nuevo, sin existencia: el primer movimiento la suma. */
  static nuevo(
    datos: Omit<DatosLote, 'cantidadDisponible' | 'esTecnico' | 'creadoEn'>,
    ahora: Date,
  ): Lote {
    return new Lote({
      ...datos,
      cantidadDisponible: '0.00',
      esTecnico: datos.codigoLote === CODIGO_LOTE_TECNICO,
      creadoEn: ahora,
    });
  }

  /** Vencido: su fecha es anterior a `hoy` (`YYYY-MM-DD`, día local de la clínica). */
  estaVencidoEl(hoy: string): boolean {
    return this.fechaVencimiento !== null && this.fechaVencimiento < hoy;
  }
}
