// Feature M1-001
import { ErrorDominio } from './error-dominio';

export class EspecieNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La especie no existe en la clínica.') {
    super('ESPECIE_NO_ENCONTRADA', 404, mensaje);
  }
}
