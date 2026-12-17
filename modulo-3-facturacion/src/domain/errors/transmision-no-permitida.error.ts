// Feature M3-013
import { ErrorDominio } from './error-dominio';
export class TransmisionNoPermitidaError extends ErrorDominio {
  constructor() {
    super(
      'TRANSMISION_NO_PERMITIDA',
      409,
      'El documento no tiene una transmisión fallida que reintentar.',
    );
  }
}
