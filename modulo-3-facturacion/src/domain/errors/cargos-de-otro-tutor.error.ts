// Feature M3-010
import { ErrorDominio } from './error-dominio';

export class CargosDeOtroTutorError extends ErrorDominio {
  constructor() {
    super(
      'CARGOS_DE_OTRO_TUTOR',
      409,
      'Todos los cargos de una factura deben ser del mismo tutor y de la sede activa.',
    );
  }
}
