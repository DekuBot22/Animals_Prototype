// Feature M2-003
import type { FichaPaciente, ResumenPaciente } from '../../../model/citas/ficha-paciente';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';

export const CONSULTAR_PACIENTE_Y_TUTOR_M1 = Symbol('CONSULTAR_PACIENTE_Y_TUTOR_M1');

export interface ConsultarPacienteYTutorM1UseCase {
  buscarMascotas(
    q: string,
    paginacion?: Partial<ParametrosPaginacion>,
  ): Promise<Pagina<ResumenPaciente>>;
  obtenerFicha(mascotaId: string): Promise<FichaPaciente>;
}
