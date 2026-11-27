// Feature M0-002
import { ErrorDominio } from './error-dominio';

export class ZonaHorariaInvalidaError extends ErrorDominio {
  constructor(mensaje: string = 'La zona horaria no es una zona IANA válida.') {
    super('ZONA_HORARIA_INVALIDA', 400, mensaje);
  }
}
