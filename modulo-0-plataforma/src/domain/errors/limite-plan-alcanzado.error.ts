// Feature M0-002
import { ErrorDominio } from './error-dominio';

export class LimitePlanAlcanzadoError extends ErrorDominio {
  constructor(mensaje: string = 'El plan de la clínica no permite más sedes o usuarios.') {
    super('LIMITE_PLAN_ALCANZADO', 409, mensaje);
  }
}
