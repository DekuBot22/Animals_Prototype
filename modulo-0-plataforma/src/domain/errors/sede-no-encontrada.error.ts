// Feature M0-003
import { ErrorDominio } from './error-dominio';

export class SedeNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La sede no existe en la clínica.') {
    super('SEDE_NO_ENCONTRADA', 404, mensaje);
  }
}
