// Feature M4-009
// Servicio de dominio puro `AsignadorFefo` (BR-001): reparte una cantidad entre los lotes de un producto
// en una sede, primero el que vence antes. Un lote solo se ofrece si no está vencido (su fecha no es
// anterior a `hoy`, el día local de la clínica), no es el lote técnico `SIN-LOTE` y tiene existencia
// mayor que 0. Usa el mismo orden FEFO de la consulta de existencias (M4-004). Lo reutilizará M4-010.
import { Decimales, formatearDecimal } from '../shared/decimal-texto';
import { fefo } from './existencia-disponible';
import type { Lote } from './lote';

export interface LoteSugerido {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`. */
  fechaVencimiento: string;
  /** Lo que se sugiere sacar de este lote (texto decimal, 2 decimales, > 0). */
  cantidad: string;
  /** Existencia del lote al consultar (texto decimal, 2 decimales). */
  existencia: string;
}

export interface AsignacionFefo {
  sugeridos: LoteSugerido[];
  /** Lo que los lotes no alcanzan a cubrir (texto decimal, 2 decimales; `0.00` si se cubre todo). */
  sinCubrir: string;
}

/** Lotes que se pueden ofrecer para sacar mercancía: vigentes, no técnicos y con existencia. */
export function lotesOfrecibles(lotes: readonly Lote[], hoy: string): Lote[] {
  return lotes
    .filter(
      (l) =>
        !l.esTecnico &&
        !l.estaVencidoEl(hoy) &&
        new Decimales(l.cantidadDisponible).isPositive() &&
        !new Decimales(l.cantidadDisponible).isZero(),
    )
    .sort(fefo);
}

export class AsignadorFefo {
  /**
   * Reparte `cantidad` (texto decimal > 0) entre los lotes ofrecibles, en orden FEFO: de cada lote
   * toma lo que hay hasta cubrir lo pedido. Lo que no alcanza queda en `sinCubrir`.
   */
  static asignar(lotes: readonly Lote[], cantidad: string, hoy: string): AsignacionFefo {
    let resto = new Decimales(cantidad);
    const sugeridos: LoteSugerido[] = [];
    for (const lote of lotesOfrecibles(lotes, hoy)) {
      if (resto.lte(0)) break;
      const existencia = new Decimales(lote.cantidadDisponible);
      const tomar = Decimales.min(resto, existencia);
      sugeridos.push({
        loteId: lote.id,
        codigoLote: lote.codigoLote,
        fechaVencimiento: lote.fechaVencimiento!,
        cantidad: formatearDecimal(tomar, 2),
        existencia: formatearDecimal(existencia, 2),
      });
      resto = resto.minus(tomar);
    }
    return { sugeridos, sinCubrir: formatearDecimal(Decimales.max(resto, 0), 2) };
  }
}
