// Feature M4-006
// Feature M4-009 (`lotesSinExistencia`: la regla de los lotes en 0 o negativos se extrae aquí y la reutiliza el detalle de la receta)
// Producto con existencia: la vista pública del catálogo y del inventario de una sede (servicio
// S-M4-01). La existencia es la «existencia disponible» de M4-004 (suma de los lotes NO vencidos,
// incluidos negativos y el lote técnico SIN-LOTE; se reutiliza `consolidarExistencia`, no se
// reescribe). Los lotes de la respuesta NUNCA incluyen vencidos ni el lote técnico (no tiene fecha
// de vencimiento y el contrato exige una); primero van los de saldo positivo en orden FEFO y al
// final los de saldo 0 o negativo. Sin NestJS ni Prisma.
import type { Producto } from '../catalogo/producto';
import { Decimales, formatearDecimal } from '../shared/decimal-texto';
import { consolidarExistencia } from './existencia-disponible';
import type { Lote } from './lote';

export interface LoteDeProducto {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`. */
  fechaVencimiento: string;
  /** Texto decimal con 2 decimales; puede ser 0 o negativo. */
  cantidadDisponible: string;
}

export interface ProductoConExistencia {
  producto: Producto;
  /** Suma de los lotes no vencidos de la sede (texto decimal, 2 decimales; puede ser negativa). */
  existenciaSede: string;
  lotes: LoteDeProducto[];
}

function fefo(a: Lote, b: Lote): number {
  const fa = a.fechaVencimiento ?? '';
  const fb = b.fechaVencimiento ?? '';
  if (fa !== fb) return fa < fb ? -1 : 1;
  return a.codigoLote.localeCompare(b.codigoLote) || a.id.localeCompare(b.id);
}

/**
 * Regla S-M4-01 de los lotes «agotados o negativos»: vigentes (no vencidos al día local `hoy`), que no
 * son el lote técnico, con existencia 0 o negativa, en orden FEFO. Se pueden usar para registrar un
 * hecho físico con advertencia. La reutiliza M4-009 (detalle de la receta); no se duplica.
 */
export function lotesSinExistencia(lotesDeLaSede: readonly Lote[], hoy: string): Lote[] {
  return lotesDeLaSede
    .filter((l) => !l.estaVencidoEl(hoy) && !l.esTecnico)
    .filter((l) => !new Decimales(l.cantidadDisponible).gt(0))
    .sort(fefo);
}

/** `hoy` es el día local de la clínica (`AAAA-MM-DD`); el día del vencimiento todavía sirve. */
export function consolidarProductoConExistencia(
  producto: Producto,
  lotesDeLaSede: readonly Lote[],
  hoy: string,
): ProductoConExistencia {
  const vigentes = lotesDeLaSede.filter((l) => !l.estaVencidoEl(hoy));
  const reales = vigentes.filter((l) => !l.esTecnico).sort(fefo);
  const conSaldo = reales.filter((l) => new Decimales(l.cantidadDisponible).gt(0));
  const agotadosONegativos = lotesSinExistencia(lotesDeLaSede, hoy);
  return {
    producto,
    existenciaSede: consolidarExistencia(lotesDeLaSede, hoy).existencia,
    lotes: [...conSaldo, ...agotadosONegativos].map((l) => ({
      loteId: l.id,
      codigoLote: l.codigoLote,
      fechaVencimiento: l.fechaVencimiento as string,
      cantidadDisponible: formatearDecimal(l.cantidadDisponible, 2),
    })),
  };
}

/** «Solo con existencia»: la existencia disponible es mayor que 0. */
export function tieneExistencia(vista: ProductoConExistencia): boolean {
  return new Decimales(vista.existenciaSede).gt(0);
}
