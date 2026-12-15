// Feature M3-001
import { ErrorDominio } from './error-dominio';

export class ConfiguracionFiscalNoEncontradaError extends ErrorDominio {
  constructor() {
    super(
      'CONFIGURACION_FISCAL_NO_ENCONTRADA',
      404,
      'La clínica aún no tiene datos del emisor configurados.',
    );
  }
}
