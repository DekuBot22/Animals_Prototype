// Feature M4-011
// Puerto de entrada de «Consultar alertas de stock y vencimiento»: las alertas y su resumen son de la
// sede activa (auxiliar de farmacia y administrador); los días de aviso son de la clínica (solo el
// administrador los cambia). Las alertas se calculan en cada consulta, nunca se guardan.
import type { Alerta, ResumenDeAlertas } from '../../../model/inventario/alerta';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface ConsultaDeAlertas {
  tipo?: unknown;
}

export interface CambioDeConfiguracionDeAlertas {
  diasAvisoVencimiento?: unknown;
  version?: unknown;
}

export interface ConfiguracionDeAlertasVista {
  diasAvisoVencimiento: number;
  version: number;
}

export interface ConsultarAlertasDeStockYVencimientoUseCase {
  /** 400 si `tipo` no es uno de los cuatro. Orden: tipo, vencimiento, producto, lote. */
  listar(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeAlertas,
  ): Promise<{ items: Alerta[] }>;

  /** Total por tipo para el indicador del menú (los mismos números que `listar`). */
  resumen(actor: UsuarioAutenticado, sedeId: string): Promise<ResumenDeAlertas>;

  /** Los días de aviso de la clínica (60 y versión 0 si nunca se han guardado). */
  obtenerConfiguracion(actor: UsuarioAutenticado): Promise<ConfiguracionDeAlertasVista>;

  /** 400 `DATOS_INVALIDOS` fuera de 1 a 365; 409 `VERSION_EN_CONFLICTO` si la versión no es la actual. */
  cambiarConfiguracion(
    actor: UsuarioAutenticado,
    cambio: CambioDeConfiguracionDeAlertas,
  ): Promise<ConfiguracionDeAlertasVista>;
}

export const CONSULTAR_ALERTAS_DE_STOCK_Y_VENCIMIENTO_USE_CASE = Symbol(
  'CONSULTAR_ALERTAS_DE_STOCK_Y_VENCIMIENTO_USE_CASE',
);
