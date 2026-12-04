// Feature M4-004
// Cliente de «Existencias y kardex»: consultas de la sede activa (`X-Sede-Id`). Cantidades y saldos
// van y vienen como texto decimal, nunca como número.
import { leerSedeActiva } from '../auth/sedeActiva';
import { peticion } from './http';

export interface LoteConsultadoApi {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`; nulo en el lote técnico `SIN-LOTE`. */
  fechaVencimiento: string | null;
  /** Con signo si es negativo (`"-3.00"`). */
  cantidadDisponible: string;
  vencido: boolean;
  negativo: boolean;
}

export interface ExistenciaApi {
  productoId: string;
  codigo: string;
  nombre: string;
  unidad: string;
  stockMinimo: string;
  /** Suma de los lotes no vencidos. */
  existencia: string;
  bajoMinimo: boolean;
  /** Primero los vigentes en orden FEFO y al final los vencidos. */
  lotes: LoteConsultadoApi[];
}

export interface MovimientoDeKardexApi {
  movimientoId: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  ocurridoEn: string;
  tipo: string;
  origenTipo: string;
  origenId: string;
  referencia: string | null;
  loteId: string;
  codigoLote: string;
  cantidad: string;
  saldoLote: string;
  costoUnitario: string | null;
  registradoPor: string | null;
}

export interface Pagina<T> {
  items: T[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface FiltroDeExistencias {
  q?: string;
  categoria?: string;
  soloBajoMinimo?: boolean;
  pagina?: number;
  tamanoPagina?: number;
}

export interface FiltroDeKardex {
  productoId: string;
  desde: string;
  hasta: string;
  loteId?: string;
  pagina?: number;
  tamanoPagina?: number;
}

const sede = () => leerSedeActiva() ?? undefined;

export const listarExistencias = (filtro: FiltroDeExistencias = {}) =>
  peticion<Pagina<ExistenciaApi>>('/api/existencias', {
    sedeId: sede(),
    consulta: {
      q: filtro.q || undefined,
      categoria: filtro.categoria || undefined,
      soloBajoMinimo: filtro.soloBajoMinimo ? true : undefined,
      pagina: filtro.pagina,
      tamanoPagina: filtro.tamanoPagina,
    },
  });

export const consultarKardex = (filtro: FiltroDeKardex) =>
  peticion<Pagina<MovimientoDeKardexApi>>('/api/kardex', {
    sedeId: sede(),
    consulta: {
      productoId: filtro.productoId,
      desde: filtro.desde,
      hasta: filtro.hasta,
      loteId: filtro.loteId || undefined,
      pagina: filtro.pagina,
      tamanoPagina: filtro.tamanoPagina,
    },
  });
