// Feature M2-004
import type { ServicioAgendable } from '../../../model/citas/servicio-agendable';
import type { ConsultaServicios, ListaServicios } from '../../out/pacientes.port';

export const CONSULTAR_CATALOGO_DE_SERVICIOS_M1 = Symbol('CONSULTAR_CATALOGO_DE_SERVICIOS_M1');

export interface ConsultarCatalogoDeServiciosM1UseCase {
  listarServicios(consulta?: Partial<ConsultaServicios>): Promise<ListaServicios>;
  obtenerServicio(servicioId: string): Promise<ServicioAgendable>;
}
