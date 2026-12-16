// Feature M3-010
import { ErrorDominio } from './error-dominio';

export class HospitalizacionEnCursoError extends ErrorDominio {
  constructor() {
    super(
      'HOSPITALIZACION_EN_CURSO',
      409,
      'Hay cargos de una hospitalización sin alta; se facturan cuando llegue el alta.',
    );
  }
}
