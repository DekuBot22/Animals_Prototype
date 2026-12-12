// Feature M2-012
import { ErrorDominio } from './error-dominio';

export class MascotaYaHospitalizadaError extends ErrorDominio {
  constructor() {
    super('MASCOTA_YA_HOSPITALIZADA', 409, 'La mascota ya tiene una hospitalización activa.');
  }
}
