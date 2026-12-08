// Feature M4-005
// Puerto de entrada de «Registrar ajuste de inventario». Lo usan el controller de esta feature y,
// después, otros módulos (M3-014 registra una devolución del cliente con el motivo
// `DEVOLUCION_CLIENTE`): por eso `registrar` recibe la sede y no la lee de ninguna petición.
import type { ComandoDeAjuste, TipoDeAjuste } from '../../../model/inventario/ajuste-inventario';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export type { ComandoDeAjuste };

export interface AjusteRegistrado {
  ajusteId: string;
  tipo: TipoDeAjuste;
  /** Texto decimal > 0; en un conteo es la diferencia calculada. */
  cantidad: string;
  /** Existencia del lote tras el ajuste (texto decimal). */
  saldoLote: string;
}

/** Un lote del producto en la sede, con su existencia aunque sea 0, para elegir qué ajustar. */
export interface LoteParaAjuste {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`; nulo en el lote técnico `SIN-LOTE`. */
  fechaVencimiento: string | null;
  /** Texto decimal con signo si es negativo. */
  cantidadDisponible: string;
  vencido: boolean;
  negativo: boolean;
}

export interface RegistrarAjusteDeInventarioUseCase {
  /** Lotes del producto en la sede (incluidos los que están en 0). */
  lotesDelProducto(
    actor: UsuarioAutenticado,
    sedeId: string,
    productoId: unknown,
  ): Promise<LoteParaAjuste[]>;

  registrar(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: ComandoDeAjuste,
  ): Promise<AjusteRegistrado>;
}

export const REGISTRAR_AJUSTE_DE_INVENTARIO_USE_CASE = Symbol(
  'REGISTRAR_AJUSTE_DE_INVENTARIO_USE_CASE',
);
