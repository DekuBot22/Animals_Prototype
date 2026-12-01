// Feature M1-004
import { ErrorDominio } from './error-dominio';

/** Otra mascota de la clínica ya tiene ese microchip (FR-003). */
export class MicrochipDuplicadoError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe una mascota con ese microchip.') {
    super('MICROCHIP_DUPLICADO', 409, mensaje);
  }
}
