// Feature M1-014
import { ErrorDominio } from './error-dominio';

/** Solo una atención FINALIZADA admite adendas: un borrador se edita directamente. */
export class AdendaSoloFinalizadaError extends ErrorDominio {
  constructor(mensaje: string = 'Solo se agregan adendas a atenciones finalizadas.') {
    super('ADENDA_SOLO_FINALIZADA', 409, mensaje);
  }
}
