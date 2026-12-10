// Feature M2-003
import { ErrorDominio } from './error-dominio';

export class TutorNoEncontradoError extends ErrorDominio {
  constructor() {
    super('TUTOR_NO_ENCONTRADO', 404, 'El tutor no existe en la clínica.');
  }
}
