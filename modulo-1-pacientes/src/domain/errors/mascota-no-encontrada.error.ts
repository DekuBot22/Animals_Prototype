// Feature M1-004
import { ErrorDominio } from './error-dominio';

/** La mascota no existe en la clínica (o es de otra: para quien pregunta no existe). */
export class MascotaNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La mascota no existe en la clínica.') {
    super('MASCOTA_NO_ENCONTRADA', 404, mensaje);
  }
}
