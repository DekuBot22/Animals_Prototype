// Feature M1-009
import { ErrorDominio } from './error-dominio';

/** La atención no existe en la clínica (o es de otra: para quien pregunta no existe). */
export class AtencionNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La atención no existe en la clínica.') {
    super('ATENCION_NO_ENCONTRADA', 404, mensaje);
  }
}
