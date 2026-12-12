// Feature M2-012
import { ErrorDominio } from './error-dominio';

export class JaulaFueraDeServicioError extends ErrorDominio {
  constructor() {
    super('JAULA_FUERA_DE_SERVICIO', 409, 'La jaula está fuera de servicio.');
  }
}
