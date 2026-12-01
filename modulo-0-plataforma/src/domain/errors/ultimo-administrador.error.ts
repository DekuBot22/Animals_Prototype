// Feature M0-004
import { ErrorDominio } from './error-dominio';

export class UltimoAdministradorError extends ErrorDominio {
  constructor(mensaje: string = 'La clínica debe conservar al menos un administrador activo.') {
    super('ULTIMO_ADMINISTRADOR', 409, mensaje);
  }
}
