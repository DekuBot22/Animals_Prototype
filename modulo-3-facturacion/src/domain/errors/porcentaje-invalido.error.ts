// Feature M3-001
import { ErrorDominio } from './error-dominio';

export class PorcentajeInvalidoError extends ErrorDominio {
  constructor() {
    super(
      'PORCENTAJE_INVALIDO',
      400,
      'El porcentaje debe estar entre 0 y 100 con máximo 2 decimales.',
    );
  }
}
