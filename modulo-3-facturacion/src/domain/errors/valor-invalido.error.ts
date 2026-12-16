// Feature M3-011
import { ErrorDominio } from './error-dominio';

export class ValorInvalidoError extends ErrorDominio {
  constructor() {
    super(
      'VALOR_INVALIDO',
      400,
      'El valor debe ser un decimal >= 0 (o > 0 en un pago) con máximo 2 decimales.',
    );
  }
}
