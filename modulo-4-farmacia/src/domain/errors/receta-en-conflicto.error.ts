// Feature M4-008
import { ErrorDominio } from './error-dominio';

/**
 * El `recetaId` del aviso ya está guardado en otra clínica: el identificador de M1 no puede repetirse
 * entre clínicas, así que hay un defecto de origen. No se guarda nada; va a revisión manual.
 */
export class RecetaEnConflictoError extends ErrorDominio {
  constructor(mensaje: string = 'La receta ya existe en otra clínica.') {
    super('RECETA_EN_CONFLICTO', 409, mensaje);
  }
}
