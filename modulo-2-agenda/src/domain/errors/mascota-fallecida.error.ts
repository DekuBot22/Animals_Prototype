// Feature M2-003
import { ErrorDominio } from './error-dominio';

export class MascotaFallecidaError extends ErrorDominio {
  constructor() {
    super('MASCOTA_FALLECIDA', 409, 'La mascota está registrada como fallecida.');
  }
}
