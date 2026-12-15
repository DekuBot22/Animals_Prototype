// Feature M3-002
import { ErrorDominio } from './error-dominio';

export class RecargoInvalidoError extends ErrorDominio {
  constructor() {
    super(
      'RECARGO_INVALIDO',
      400,
      'La regla de recargo no es válida (horas, porcentaje o categorías).',
    );
  }
}
