// Feature M1-006
// Puerto de entrada de «Consultar paciente y tutor» (servicio S-M1-01): solo lectura. La clínica
// sale del actor (token), nunca de la ruta ni de la consulta.
import type {
  FichaPacienteVista,
  ResumenDePaciente,
  TutorFacturacionVista,
} from '../../../model/registro/ficha-resumida-paciente';
import type { Pagina } from '../../../model/shared/paginacion';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

/** Lo que llega por query, sin validar. */
export interface ConsultaDePacientes {
  q?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface ConsultarPacienteYTutorUseCase {
  /** FR-002: nombre de mascota, nombre o documento del tutor, microchip o número de historia. */
  buscar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDePacientes,
  ): Promise<Pagina<ResumenDePaciente>>;

  /** FR-003: ficha con estado y alertas. Una mascota de otra clínica es `MASCOTA_NO_ENCONTRADA`. */
  fichaDelPaciente(actor: UsuarioAutenticado, mascotaId: string): Promise<FichaPacienteVista>;

  /** Datos de contacto y facturación vigentes. Un tutor de otra clínica es `TUTOR_NO_ENCONTRADO`. */
  tutor(actor: UsuarioAutenticado, tutorId: string): Promise<TutorFacturacionVista>;
}

export const CONSULTAR_PACIENTE_Y_TUTOR_USE_CASE = Symbol('CONSULTAR_PACIENTE_Y_TUTOR_USE_CASE');
