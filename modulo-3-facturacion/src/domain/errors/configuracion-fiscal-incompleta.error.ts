// Feature M3-001
import { ErrorDominio } from './error-dominio';

export class ConfiguracionFiscalIncompletaError extends ErrorDominio {
  constructor() {
    super(
      'CONFIGURACION_FISCAL_INCOMPLETA',
      409,
      'Faltan los datos del emisor, la numeración vigente o las tarifas de impuesto.',
    );
  }
}
