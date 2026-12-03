// Feature M1-010
// Puerto de entrada de «Registrar servicios e insumos aplicados»: lo que el veterinario hace con las
// líneas de una atención en borrador (la clínica sale del token y la sede, de `X-Sede-Id`).
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type {
  AdvertenciaDeInsumo,
  ComandoAgregarInsumo,
  ComandoAgregarServicio,
} from '../../../model/clinica/insumo-aplicado';

export interface ServicioAgregado {
  lineaId: string;
}

export interface InsumoAgregado {
  lineaId: string;
  /** Solo si hay alguna (por ejemplo `EXISTENCIA_INSUFICIENTE`): no bloquea. */
  advertencias?: AdvertenciaDeInsumo[];
  /** Solo en una vacuna: la fecha propuesta o la editada (nula si el esquema no prevé otra dosis). */
  proximaDosisFecha?: string | null;
}

export interface RegistrarServiciosEInsumosAplicadosUseCase {
  agregarServicio(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoAgregarServicio,
  ): Promise<ServicioAgregado>;

  quitarServicio(actor: UsuarioAutenticado, atencionId: string, lineaId: string): Promise<void>;

  agregarInsumo(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoAgregarInsumo,
  ): Promise<InsumoAgregado>;

  quitarInsumo(actor: UsuarioAutenticado, atencionId: string, lineaId: string): Promise<void>;
}

export const REGISTRAR_SERVICIOS_E_INSUMOS_APLICADOS_USE_CASE = Symbol(
  'REGISTRAR_SERVICIOS_E_INSUMOS_APLICADOS_USE_CASE',
);
