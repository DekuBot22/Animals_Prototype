// Feature M1-009
import { ErrorDominio } from './error-dominio';

/** Una atención sin servicios no se finaliza (FR-004). */
export class AtencionSinServiciosError extends ErrorDominio {
  constructor(mensaje: string = 'La atención necesita al menos un servicio para finalizarse.') {
    super('ATENCION_SIN_SERVICIOS', 409, mensaje);
  }
}
