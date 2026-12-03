// Feature M1-012
import { ErrorDominio } from './error-dominio';

/** El consentimiento no existe en la clínica. */
export class ConsentimientoNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El consentimiento no existe.') {
    super('CONSENTIMIENTO_NO_ENCONTRADO', 404, mensaje);
  }
}
