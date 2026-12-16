// Feature M3-012
import { ErrorDominio } from './error-dominio';

export class ReferenciaRequeridaError extends ErrorDominio {
  constructor() {
    super(
      'REFERENCIA_REQUERIDA',
      400,
      'Los pagos con tarjeta o transferencia necesitan referencia.',
    );
  }
}
