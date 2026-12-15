// Feature M3-009
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type { ConsultarPacienteYTutorM1UseCase } from '../../../domain/ports/in/facturas/consultar-paciente-y-tutor-m1.use-case';
import type { PacientesPort } from '../../../domain/ports/out/pacientes.port';

export class ConsultarPacienteYTutorM1Service implements ConsultarPacienteYTutorM1UseCase {
  constructor(private readonly pacientes: PacientesPort) {}
  async obtenerTutor(tutorId: string) {
    if (!PATRON_UUID.test(tutorId)) throw new TutorNoEncontradoError();
    return this.pacientes.obtenerTutor(tutorId.toLowerCase());
  }
}
