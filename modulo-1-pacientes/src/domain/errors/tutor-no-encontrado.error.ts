// Feature M1-003
import { ErrorDominio } from './error-dominio';

/** El tutor no existe en la clínica (o es de otra: para quien pregunta no existe). */
export class TutorNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El tutor no existe en la clínica.') {
    super('TUTOR_NO_ENCONTRADO', 404, mensaje);
  }
}
