// Feature M4-011
// Alerta de inventario: situación de una sede que requiere acción. Las alertas NO se guardan: se
// calculan en cada consulta con estas reglas puras (sin NestJS ni Prisma). Reutilizan, no reescriben,
// la «existencia disponible» de M4-004 (`consolidarExistencia`, `estaBajoMinimo`) y el criterio de
// vencido de M4-003/M4-006 (`Lote.estaVencidoEl`: el día del vencimiento todavía es vigente). `hoy` es
// el día local de la clínica (`AAAA-MM-DD`, BR-001) tomado del reloj inyectado.
//
// Decisiones de diseño (por confirmar con el equipo):
// - «Por vencer»: lote no técnico con existencia > 0 que vence entre hoy y hoy + días de aviso, ambos
//   incluidos; `diasParaVencer` es 0 si vence hoy. «Vencido»: fecha < hoy y existencia > 0. Un lote nunca
//   es a la vez por vencer y vencido.
// - «Existencia negativa»: cualquier lote con existencia < 0, también el técnico SIN-LOTE.
// - «Stock bajo»: solo productos activos con mínimo definido > 0 en la sede.
import { Decimales } from '../shared/decimal-texto';
import { consolidarExistencia, estaBajoMinimo } from './existencia-disponible';
import type { Lote } from './lote';

export const TIPOS_DE_ALERTA = [
  'STOCK_BAJO',
  'EXISTENCIA_NEGATIVA',
  'POR_VENCER',
  'VENCIDO',
] as const;
export type TipoDeAlerta = (typeof TIPOS_DE_ALERTA)[number];

export interface ProductoDeAlerta {
  productoId: string;
  codigo: string;
  nombre: string;
  unidad: string;
}

export interface Alerta {
  tipo: TipoDeAlerta;
  producto: ProductoDeAlerta;
  lote?: { loteId: string; codigoLote: string };
  /** Texto decimal con 2 decimales: la existencia disponible (stock bajo) o la del lote. */
  cantidad: string;
  /** Solo en `STOCK_BAJO`: el mínimo de la sede (texto decimal). */
  stockMinimo?: string;
  /** Solo en `POR_VENCER` y `VENCIDO` (`AAAA-MM-DD`). */
  fechaVencimiento?: string;
  /** Solo en `POR_VENCER`: días que faltan (0 si vence hoy). */
  diasParaVencer?: number;
}

export type ResumenDeAlertas = Record<TipoDeAlerta, number>;

const MS_POR_DIA = 86_400_000;
const aUtc = (ymd: string): number => {
  const [anio, mes, dia] = ymd.split('-').map(Number);
  return Date.UTC(anio, mes - 1, dia);
};

/** Días de calendario de `desde` a `hasta` (`AAAA-MM-DD`); negativo si `hasta` es anterior. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / MS_POR_DIA);
}

/** `AAAA-MM-DD` de `ymd` más `dias` días de calendario. */
export function sumarDias(ymd: string, dias: number): string {
  return new Date(aUtc(ymd) + dias * MS_POR_DIA).toISOString().slice(0, 10);
}

export type ClaseDeLote = 'EXISTENCIA_NEGATIVA' | 'POR_VENCER' | 'VENCIDO';

/**
 * Qué alerta de lote le toca (o `null`). Un lote en 0 no alerta; el negativo siempre es
 * «Existencia negativa» (aunque además esté vencido, no hay nada que dar de baja).
 */
export function clasificarLote(lote: Lote, hoy: string, diasAviso: number): ClaseDeLote | null {
  const cantidad = new Decimales(lote.cantidadDisponible);
  if (cantidad.isNegative() && !cantidad.isZero()) return 'EXISTENCIA_NEGATIVA';
  if (!cantidad.gt(0) || lote.esTecnico || lote.fechaVencimiento === null) return null;
  if (lote.estaVencidoEl(hoy)) return 'VENCIDO';
  return diasEntre(hoy, lote.fechaVencimiento) <= diasAviso ? 'POR_VENCER' : null;
}

export function alertaDeLote(
  clase: ClaseDeLote,
  lote: Lote,
  producto: ProductoDeAlerta,
  hoy: string,
): Alerta {
  const base = {
    tipo: clase,
    producto,
    lote: { loteId: lote.id, codigoLote: lote.codigoLote },
    cantidad: lote.cantidadDisponible,
  };
  if (clase === 'EXISTENCIA_NEGATIVA') return base;
  const fechaVencimiento = lote.fechaVencimiento as string;
  if (clase === 'VENCIDO') return { ...base, fechaVencimiento };
  return { ...base, fechaVencimiento, diasParaVencer: diasEntre(hoy, fechaVencimiento) };
}

/**
 * «Stock bajo»: existencia disponible (lotes no vencidos, con negativos y SIN-LOTE) menor que el mínimo
 * de la sede, que debe estar definido (> 0). Devuelve `null` si no hay alerta.
 */
export function alertaDeStockBajo(
  producto: ProductoDeAlerta,
  stockMinimo: string,
  lotes: readonly Lote[],
  hoy: string,
): Alerta | null {
  if (!new Decimales(stockMinimo).gt(0)) return null;
  const { existencia } = consolidarExistencia(lotes, hoy);
  if (!estaBajoMinimo(existencia, stockMinimo)) return null;
  return { tipo: 'STOCK_BAJO', producto, cantidad: existencia, stockMinimo };
}

const ORDEN_TIPO = new Map<TipoDeAlerta, number>(TIPOS_DE_ALERTA.map((t, i) => [t, i]));

/** Orden estable: por tipo, después por vencimiento (los que vencen antes primero), producto y lote. */
export function ordenarAlertas(alertas: readonly Alerta[]): Alerta[] {
  return [...alertas].sort(
    (a, b) =>
      (ORDEN_TIPO.get(a.tipo) as number) - (ORDEN_TIPO.get(b.tipo) as number) ||
      (a.fechaVencimiento ?? '').localeCompare(b.fechaVencimiento ?? '') ||
      a.producto.nombre.localeCompare(b.producto.nombre) ||
      a.producto.productoId.localeCompare(b.producto.productoId) ||
      (a.lote?.codigoLote ?? '').localeCompare(b.lote?.codigoLote ?? '') ||
      (a.lote?.loteId ?? '').localeCompare(b.lote?.loteId ?? ''),
  );
}

export function resumirAlertas(alertas: readonly Alerta[]): ResumenDeAlertas {
  const resumen: ResumenDeAlertas = {
    STOCK_BAJO: 0,
    EXISTENCIA_NEGATIVA: 0,
    POR_VENCER: 0,
    VENCIDO: 0,
  };
  for (const a of alertas) resumen[a.tipo] += 1;
  return resumen;
}
