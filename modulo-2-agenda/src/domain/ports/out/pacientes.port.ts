// Feature M2-003
// Feature M2-005
// Feature M2-004
import type { DatosTutor, FichaPaciente, ResumenPaciente } from '../../model/citas/ficha-paciente';
import type { ServicioAgendable } from '../../model/citas/servicio-agendable';
import type { Pagina, ParametrosPaginacion } from '../../model/shared/paginacion';

export const PACIENTES_PORT = Symbol('PACIENTES_PORT');

export interface ConsultaMascotas extends ParametrosPaginacion {
  q: string;
}

export interface ConsultaServicios {
  agendable: boolean;
  q?: string;
}

export interface ResumenServicio extends ServicioAgendable {
  servicioId: string;
}

export interface DetalleServicio extends ServicioAgendable {
  agendable: boolean;
}

export type ListaServicios = { items: ResumenServicio[] } | Pagina<ResumenServicio>;

/** Las consultas se ejecutan en el contexto del usuario que realiza la petición. */
export interface PacientesPort {
  buscarMascotas(consulta: ConsultaMascotas): Promise<Pagina<ResumenPaciente>>;
  obtenerFicha(mascotaId: string): Promise<FichaPaciente>;
  obtenerTutor(tutorId: string): Promise<DatosTutor>;
  listarServicios(consulta?: ConsultaServicios): Promise<ListaServicios>;
  obtenerServicio(servicioId: string): Promise<DetalleServicio>;
}
