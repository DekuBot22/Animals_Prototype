// Feature M4-008
import { ErrorDominio } from './error-dominio';

/**
 * El aviso es válido, pero la base de datos rechaza guardarlo de forma permanente (valor demasiado
 * largo, referencia inexistente, restricción de regla o ítem repetido). Reintentar no lo arregla: va a
 * revisión manual y a la cola de mensajes muertos, nunca a reintento.
 */
export class RecetaNoGuardableError extends ErrorDominio {
  constructor(
    mensaje: string = 'La receta no se puede guardar tal como llegó. Un administrador debe revisarla.',
  ) {
    super('RECETA_NO_GUARDABLE', 409, mensaje);
  }
}
