// Feature M3-001
import { ErrorDominio } from './error-dominio';

export class SinResolucionVigenteError extends ErrorDominio {
  constructor() {
    super(
      'SIN_RESOLUCION_VIGENTE',
      409,
      'No hay una numeración vigente con números disponibles para este documento.',
    );
  }
}
