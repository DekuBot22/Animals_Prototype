// Feature M4-011
// Cliente de «Alertas»: las alertas y su resumen son de la sede activa (`X-Sede-Id`); los días de aviso
// de vencimiento son de la clínica (solo el administrador; sin sede). Las cantidades van y vienen como
// texto decimal, nunca como número.
import { leerSedeActiva } from '../auth/sedeActiva';
import { peticion } from './http';

export const TIPOS_DE_ALERTA = [
  'STOCK_BAJO',
  'EXISTENCIA_NEGATIVA',
  'POR_VENCER',
  'VENCIDO',
] as const;
export type TipoDeAlerta = (typeof TIPOS_DE_ALERTA)[number];

export interface AlertaApi {
  tipo: TipoDeAlerta;
  producto: { productoId: string; codigo: string; nombre: string; unidad: string };
  /** No viene en `STOCK_BAJO`. `SIN-LOTE` es el lote técnico. */
  lote?: { loteId: string; codigoLote: string };
  /** Existencia disponible (stock bajo) o saldo del lote; con signo si es negativo. */
  cantidad: string;
  stockMinimo?: string;
  /** `AAAA-MM-DD`, solo en por vencer y vencido. */
  fechaVencimiento?: string;
  /** Solo en por vencer (0 si vence hoy). */
  diasParaVencer?: number;
}

export type ResumenDeAlertasApi = Record<TipoDeAlerta, number>;

export interface ConfiguracionDeAlertasApi {
  diasAvisoVencimiento: number;
  /** 0 si la clínica nunca la ha guardado. */
  version: number;
}

const sede = () => leerSedeActiva() ?? undefined;

export const listarAlertas = () =>
  peticion<{ items: AlertaApi[] }>('/api/alertas', { sedeId: sede() });

export const resumenDeAlertas = () =>
  peticion<ResumenDeAlertasApi>('/api/alertas/resumen', { sedeId: sede() });

export const consultarConfiguracionDeAlertas = () =>
  peticion<ConfiguracionDeAlertasApi>('/admin/configuracion-alertas');

export const cambiarConfiguracionDeAlertas = (diasAvisoVencimiento: number, version: number) =>
  peticion<ConfiguracionDeAlertasApi>('/admin/configuracion-alertas', {
    method: 'PUT',
    body: { diasAvisoVencimiento, version },
  });

export const totalDeAlertas = (resumen: ResumenDeAlertasApi): number =>
  TIPOS_DE_ALERTA.reduce((suma, tipo) => suma + resumen[tipo], 0);

// El indicador del menú y la pantalla se enteran de que las alertas cambiaron (se cargaron de nuevo,
// se ajustó un lote o se cambiaron los días de aviso) sin recargar la página.
type Oyente = () => void;
const oyentes = new Set<Oyente>();

/** Avisa que las alertas pueden haber cambiado. */
export function avisarCambioDeAlertas(): void {
  oyentes.forEach((oyente) => oyente());
}

/** Escucha los avisos de cambio. Devuelve la función para dejar de escuchar. */
export function suscribirCambioDeAlertas(oyente: Oyente): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}
