// Feature M0-002
import { ErrorDominio } from './error-dominio';

export class ClinicaNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La clínica no existe.') {
    super('CLINICA_NO_ENCONTRADA', 404, mensaje);
  }
}
