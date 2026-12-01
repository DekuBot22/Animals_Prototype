// Feature M1-007
// Puerto de entrada de «Consultar catálogo de servicios» (S-M1-02): solo lectura de los servicios
// activos para la agenda de M2 y las pantallas de M1.
import type { ServicioVistaConsulta } from '../../../model/catalogos/servicio-vista-consulta';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface ConsultaDelCatalogo {
  /** Texto que debe aparecer en el código o en el nombre. */
  q?: string;
  categoria?: string;
  /** `true` = solo los que se pueden agendar; `false` = solo los que no; ausente = todos. */
  agendable?: boolean;
}

export interface ConsultarCatalogoDeServiciosUseCase {
  /** FR-001, FR-002: servicios activos de la clínica del usuario, por nombre. */
  listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDelCatalogo,
  ): Promise<{ items: ServicioVistaConsulta[] }>;

  /** Un servicio activo; archivado, inexistente o de otra clínica es `SERVICIO_NO_ENCONTRADO`. */
  obtener(actor: UsuarioAutenticado, servicioId: string): Promise<ServicioVistaConsulta>;
}

export const CONSULTAR_CATALOGO_DE_SERVICIOS_USE_CASE = Symbol(
  'CONSULTAR_CATALOGO_DE_SERVICIOS_USE_CASE',
);
