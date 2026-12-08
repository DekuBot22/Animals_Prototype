// Feature M4-010
import { ErrorDominio } from './error-dominio';

/**
 * El aviso es válido, pero la base de datos rechaza guardar el movimiento de forma permanente (valor
 * fuera de rango, referencia inexistente o restricción de regla). Reintentar no lo arregla: va a revisión
 * manual y a la cola de mensajes muertos, nunca a reintento. La violación de la idempotencia por línea
 * NO es esto: es una carrera entre dos avisos de la misma línea y el reintento la resuelve.
 */
export class MovimientoNoRegistrableError extends ErrorDominio {
  constructor(
    mensaje: string = 'El movimiento de inventario no se puede registrar tal como llegó. Un administrador debe revisarlo.',
  ) {
    super('MOVIMIENTO_NO_REGISTRABLE', 409, mensaje);
  }
}
