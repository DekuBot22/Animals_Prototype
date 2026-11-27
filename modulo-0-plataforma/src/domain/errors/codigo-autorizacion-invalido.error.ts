// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class CodigoAutorizacionInvalidoError extends ErrorDominio {
  constructor(mensaje: string = 'El código no existe, venció o ya se usó.') {
    super('CODIGO_AUTORIZACION_INVALIDO', 400, mensaje);
  }
}
