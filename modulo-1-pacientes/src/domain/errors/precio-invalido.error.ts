// Feature M1-002
import { ErrorDominio } from './error-dominio';

/** Un importe que no es un decimal >= 0 con máximo 2 decimales (NFR-002: nunca coma flotante). */
export class PrecioInvalidoError extends ErrorDominio {
  constructor(
    campo: string,
    mensaje: string = 'El precio debe ser un decimal >= 0 con máximo 2 decimales.',
  ) {
    super('PRECIO_INVALIDO', 400, mensaje, [
      { campo, problema: 'Debe ser un decimal >= 0 con máximo 2 decimales' },
    ]);
  }
}
