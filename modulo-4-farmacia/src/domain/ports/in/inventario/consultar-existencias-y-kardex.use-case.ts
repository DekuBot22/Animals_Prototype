// Feature M4-004
// Puerto de entrada de «Consultar existencias y kardex»: solo lectura, en la sede activa.
import type { LoteConsultado } from '../../../model/inventario/existencia-disponible';
import type { Pagina } from '../../../model/shared/paginacion';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface ConsultaDeExistencias {
  q?: unknown;
  categoria?: unknown;
  soloBajoMinimo?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface ExistenciaVista {
  productoId: string;
  codigo: string;
  nombre: string;
  unidad: string;
  stockMinimo: string;
  /** Suma de los lotes no vencidos (incluidos negativos y SIN-LOTE). */
  existencia: string;
  bajoMinimo: boolean;
  /** Vigentes en orden FEFO y después los vencidos (con `vencido: true`). */
  lotes: LoteConsultado[];
}

export interface ConsultaDeKardex {
  productoId?: unknown;
  desde?: unknown;
  hasta?: unknown;
  loteId?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface MovimientoDeKardexVista {
  movimientoId: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  ocurridoEn: string;
  tipo: string;
  origenTipo: string;
  origenId: string;
  /** Por ejemplo `RX-000045` o `Entrada FV-10234`. */
  referencia: string | null;
  loteId: string;
  codigoLote: string;
  /** Con signo, texto decimal. */
  cantidad: string;
  /** Saldo del lote después del movimiento. */
  saldoLote: string;
  costoUnitario: string | null;
  registradoPor: string | null;
}

export interface ConsultarExistenciasYKardexUseCase {
  existencias(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeExistencias,
  ): Promise<Pagina<ExistenciaVista>>;

  /** 400 si el filtro no es válido; 404 si el producto no existe en la clínica o está archivado. */
  kardex(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeKardex,
  ): Promise<Pagina<MovimientoDeKardexVista>>;
}

export const CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE = Symbol(
  'CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE',
);
