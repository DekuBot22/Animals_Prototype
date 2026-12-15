// Feature M3-001
import { ErrorDominio, type DetalleError } from './error-dominio';

export class ResolucionInvalidaError extends ErrorDominio {
  constructor(detalles?: DetalleError[]) {
    super(
      'RESOLUCION_INVALIDA',
      400,
      'El rango, las fechas o el prefijo de la numeración no son válidos.',
      detalles,
    );
  }
}
