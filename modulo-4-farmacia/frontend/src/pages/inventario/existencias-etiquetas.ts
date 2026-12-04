// Feature M4-004
// Textos en español de «Existencias y kardex» y utilidades de presentación (sin pasar por `number`).
import { formatearCantidad } from '../../lib/importes';

export const ETIQUETA_TIPO_DE_MOVIMIENTO: Record<string, string> = {
  ENTRADA: 'Entrada',
  SALIDA_ATENCION: 'Salida por atención',
  SALIDA_DISPENSACION: 'Salida por dispensación',
  SALIDA_VENTA: 'Salida por venta',
  AJUSTE_POSITIVO: 'Ajuste (aumenta)',
  AJUSTE_NEGATIVO: 'Ajuste (disminuye)',
};

export const etiquetaDeTipo = (tipo: string): string => ETIQUETA_TIPO_DE_MOVIMIENTO[tipo] ?? tipo;

/** `"-3.00"` → `"−3"`, `"50.50"` → `"50,5"`: cantidades con signo y formato colombiano. */
export function cantidadConSigno(texto: string): string {
  const t = texto.trim();
  if (t.startsWith('-')) return `−${formatearCantidad(t.slice(1))}`;
  return formatearCantidad(t);
}

/** El lote técnico se muestra como «Sin lote». */
export const nombreDeLote = (codigo: string): string =>
  codigo === 'SIN-LOTE' ? 'Sin lote' : codigo;

/** Hoy (`AAAA-MM-DD`) en la zona horaria de la clínica, nunca en la del navegador. */
export function hoyEnZona(zona: string, ahora: Date = new Date()): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(ahora)
      .map((p) => [p.type, p.value]),
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}
