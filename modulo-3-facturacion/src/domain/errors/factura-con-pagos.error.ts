// Feature M3-014
import { ErrorDominio } from './error-dominio';

export class FacturaConPagosError extends ErrorDominio {
  constructor() {
    super(
      'FACTURA_CON_PAGOS',
      409,
      'La factura tiene pagos vigentes; regístrelos como devueltos antes de anularla.',
    );
  }
}
