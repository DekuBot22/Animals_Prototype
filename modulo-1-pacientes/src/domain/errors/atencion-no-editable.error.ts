// Feature M1-009
import { ErrorDominio } from './error-dominio';

/** Una atención finalizada es inmutable (BR-001): no se edita, no se finaliza otra vez y no se descarta; las correcciones son adendas (M1-014). */
export class AtencionNoEditableError extends ErrorDominio {
  constructor(mensaje: string = 'La atención ya está finalizada; use una adenda.') {
    super('ATENCION_NO_EDITABLE', 409, mensaje);
  }
}
