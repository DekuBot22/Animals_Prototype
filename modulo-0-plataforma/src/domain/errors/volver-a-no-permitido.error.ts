// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class VolverANoPermitidoError extends ErrorDominio {
  constructor(mensaje: string = 'La URL de retorno no está en la lista de apps permitidas.') {
    super('VOLVER_A_NO_PERMITIDO', 400, mensaje);
  }
}
