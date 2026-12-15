// Feature M3-009
import type { DatosAdquiriente } from '../../model/facturas/datos-adquiriente';

export interface PacientesPort {
  obtenerTutor(tutorId: string): Promise<DatosAdquiriente>;
}
export const PACIENTES_PORT = Symbol('PACIENTES_PORT');
