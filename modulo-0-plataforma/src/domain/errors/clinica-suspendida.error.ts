// Feature M0-001
import { ErrorDominio } from './error-dominio';

export class ClinicaSuspendidaError extends ErrorDominio {
  constructor(mensaje: string = 'La suscripción de la clínica está suspendida.') {
    super('CLINICA_SUSPENDIDA', 403, mensaje);
  }
}
