// Feature M3-009
import type { DatosAdquiriente } from '../../../model/facturas/datos-adquiriente';

export interface ConsultarPacienteYTutorM1UseCase {
  obtenerTutor(tutorId: string): Promise<DatosAdquiriente>;
}
export const CONSULTAR_PACIENTE_Y_TUTOR_M1 = Symbol('CONSULTAR_PACIENTE_Y_TUTOR_M1');
