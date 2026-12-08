// Feature M4-004
// Feature M4-009 (`fefo` se exporta para que `AsignadorFefo` use el mismo orden)
// Existencia disponible de un producto en una sede (decisión de diseño por confirmar): es la suma de
// los lotes NO vencidos, incluidos los negativos y el lote técnico SIN-LOTE. Los lotes vencidos se
// listan aparte (al final, señalados) y no suman. Vencido = su fecha es anterior a hoy en la zona de
// la clínica; el día del vencimiento todavía sirve (como decidió M4-003). Sin NestJS ni Prisma.
import { Decimales, formatearDecimal } from '../shared/decimal-texto';
import type { Lote } from './lote';

export interface LoteConsultado {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`; nulo en el lote técnico. */
  fechaVencimiento: string | null;
  /** Texto decimal con 2 decimales; puede ser negativo. */
  cantidadDisponible: string;
  vencido: boolean;
  /** Existencia menor que 0: hay que ajustarla (M4-005). */
  negativo: boolean;
}

export interface ExistenciaConsolidada {
  /** Suma de los lotes no vencidos (texto decimal, 2 decimales). */
  existencia: string;
  /** Primero los vigentes en orden FEFO (vence antes, primero; sin vencimiento al final), después los vencidos. */
  lotes: LoteConsultado[];
}

const SIN_VENCIMIENTO_AL_FINAL = '9999-99-99';

export function fefo(a: Lote, b: Lote): number {
  const fa = a.fechaVencimiento ?? SIN_VENCIMIENTO_AL_FINAL;
  const fb = b.fechaVencimiento ?? SIN_VENCIMIENTO_AL_FINAL;
  if (fa !== fb) return fa < fb ? -1 : 1;
  return a.codigoLote.localeCompare(b.codigoLote) || a.id.localeCompare(b.id);
}

/**
 * Consolida los lotes de un producto en una sede. Los lotes en 0 no se muestran. `hoy` es el día
 * local de la clínica (`AAAA-MM-DD`).
 */
export function consolidarExistencia(lotes: readonly Lote[], hoy: string): ExistenciaConsolidada {
  const conSaldo = lotes.filter((l) => !new Decimales(l.cantidadDisponible).isZero());
  const vista = (l: Lote): LoteConsultado => ({
    loteId: l.id,
    codigoLote: l.codigoLote,
    fechaVencimiento: l.fechaVencimiento,
    cantidadDisponible: formatearDecimal(l.cantidadDisponible, 2),
    vencido: l.estaVencidoEl(hoy),
    negativo: new Decimales(l.cantidadDisponible).isNegative(),
  });
  const vigentes = conSaldo.filter((l) => !l.estaVencidoEl(hoy)).sort(fefo);
  const vencidos = conSaldo.filter((l) => l.estaVencidoEl(hoy)).sort(fefo);
  const existencia = vigentes.reduce(
    (suma, l) => suma.plus(l.cantidadDisponible),
    new Decimales(0),
  );
  return {
    existencia: formatearDecimal(existencia, 2),
    lotes: [...vigentes, ...vencidos].map(vista),
  };
}

/** Bajo el mínimo: la existencia disponible es menor que el stock mínimo de la sede. */
export function estaBajoMinimo(existencia: string, stockMinimo: string): boolean {
  return new Decimales(existencia).lt(stockMinimo);
}
