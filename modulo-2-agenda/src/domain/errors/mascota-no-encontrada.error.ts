// Feature M2-003
import { ErrorDominio } from './error-dominio';

export class MascotaNoEncontradaError extends ErrorDominio {
  constructor() {
    super('MASCOTA_NO_ENCONTRADA', 404, 'La mascota no existe en la clínica.');
  }
}
