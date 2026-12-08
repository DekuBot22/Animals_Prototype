// Feature M4-011
// Textos en español de «Alertas» y utilidades de presentación (sin pasar por `number` para las cantidades).
import type { AlertaApi, TipoDeAlerta } from '../../api/alertas';
import { formatearFecha } from '../../lib/fechas';
import { cantidadConSigno } from './existencias-etiquetas';

export const ETIQUETA_TIPO_DE_ALERTA: Record<TipoDeAlerta, string> = {
  STOCK_BAJO: 'Stock bajo',
  EXISTENCIA_NEGATIVA: 'Existencia negativa',
  POR_VENCER: 'Por vencer',
  VENCIDO: 'Vencido',
};

export const VARIANTE_DE_ALERTA: Record<TipoDeAlerta, 'warning' | 'info'> = {
  STOCK_BAJO: 'warning',
  EXISTENCIA_NEGATIVA: 'warning',
  POR_VENCER: 'info',
  VENCIDO: 'warning',
};

/** `AAAA-MM-DD` como fecha corta, sin pasar por la zona horaria del navegador. */
export const fechaDeVencimiento = (ymd: string): string =>
  formatearFecha(`${ymd}T12:00:00Z`, 'UTC');

/** «30 de 50» en el stock bajo; en los demás, la cantidad del lote (con signo si es negativa). */
export function cantidadDeAlerta(a: AlertaApi): string {
  if (a.tipo === 'STOCK_BAJO' && a.stockMinimo !== undefined) {
    return `${cantidadConSigno(a.cantidad)} de ${cantidadConSigno(a.stockMinimo)}`;
  }
  return cantidadConSigno(a.cantidad);
}

export function detalleDeAlerta(a: AlertaApi): string {
  switch (a.tipo) {
    case 'STOCK_BAJO':
      return 'La existencia disponible está por debajo del mínimo de la sede.';
    case 'EXISTENCIA_NEGATIVA':
      return 'El lote quedó en negativo: hay que ajustarlo.';
    case 'POR_VENCER': {
      const dias = a.diasParaVencer ?? 0;
      const cuando = dias === 0 ? 'Vence hoy' : dias === 1 ? 'Falta 1 día' : `Faltan ${dias} días`;
      return a.fechaVencimiento ? `${cuando} (${fechaDeVencimiento(a.fechaVencimiento)})` : cuando;
    }
    case 'VENCIDO':
      return a.fechaVencimiento
        ? `Venció el ${fechaDeVencimiento(a.fechaVencimiento)}`
        : 'Lote vencido';
  }
}
