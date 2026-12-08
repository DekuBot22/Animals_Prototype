// Feature M4-005
// Cliente de «Existencias · Ajustar»: registra un ajuste o un conteo físico de un lote de la sede
// activa (`X-Sede-Id`). Las cantidades van y vienen como texto decimal, nunca como número.
import { leerSedeActiva } from '../auth/sedeActiva';
import { peticion } from './http';

export const MOTIVOS_DE_AJUSTE = [
  'CONTEO_FISICO',
  'VENCIMIENTO',
  'DANO',
  'PERDIDA',
  'DEVOLUCION_CLIENTE',
  'CORRECCION',
  'OTRO',
] as const;
export type MotivoDeAjuste = (typeof MOTIVOS_DE_AJUSTE)[number];

export type TipoDeAjuste = 'POSITIVO' | 'NEGATIVO';

export const ETIQUETA_MOTIVO: Record<MotivoDeAjuste, string> = {
  CONTEO_FISICO: 'Conteo físico',
  VENCIMIENTO: 'Vencimiento',
  DANO: 'Daño',
  PERDIDA: 'Pérdida',
  DEVOLUCION_CLIENTE: 'Devolución del cliente',
  CORRECCION: 'Corrección',
  OTRO: 'Otro',
};

/** O `tipo` y `cantidad` (ajuste directo), o `cantidadContada` (conteo físico). */
export interface CuerpoDeAjuste {
  productoId: string;
  loteId: string;
  tipo?: TipoDeAjuste;
  cantidad?: string;
  cantidadContada?: string;
  motivo: MotivoDeAjuste;
  observacion?: string;
}

export interface AjusteRegistradoApi {
  ajusteId: string;
  tipo: TipoDeAjuste;
  /** En un conteo, la diferencia que calculó el sistema. */
  cantidad: string;
  /** Existencia del lote después del ajuste. */
  saldoLote: string;
}

export const registrarAjuste = (datos: CuerpoDeAjuste) =>
  peticion<AjusteRegistradoApi>('/api/ajustes', {
    method: 'POST',
    sedeId: leerSedeActiva() ?? undefined,
    body: datos,
  });

export interface LoteParaAjusteApi {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`; nulo en el lote técnico `SIN-LOTE`. */
  fechaVencimiento: string | null;
  /** Texto decimal; puede ser 0 o negativo. */
  cantidadDisponible: string;
  vencido: boolean;
  negativo: boolean;
}

/** Todos los lotes del producto en la sede activa, también los que están en 0. */
export const lotesParaAjustar = (productoId: string) =>
  peticion<{ items: LoteParaAjusteApi[] }>('/api/ajustes/lotes', {
    sedeId: leerSedeActiva() ?? undefined,
    consulta: { productoId },
  });
