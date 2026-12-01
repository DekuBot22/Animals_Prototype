// Feature M1-004
import { ErrorDominio } from './error-dominio';

/** Una mascota fallecida no se edita ni cambia de tutor (FR-005). */
export class MascotaFallecidaError extends ErrorDominio {
  constructor(mensaje: string = 'La mascota está registrada como fallecida.') {
    super('MASCOTA_FALLECIDA', 409, mensaje);
  }
}
