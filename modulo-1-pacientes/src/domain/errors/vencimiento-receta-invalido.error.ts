// Feature M1-011
import { ErrorDominio } from './error-dominio';

/** El vencimiento de la receta se elige entre 1 y 90 días (FR-002). */
export class VencimientoRecetaInvalidoError extends ErrorDominio {
  constructor(mensaje: string = 'La receta vence entre 1 y 90 días después de emitirse.') {
    super('VENCIMIENTO_RECETA_INVALIDO', 400, mensaje);
  }
}
