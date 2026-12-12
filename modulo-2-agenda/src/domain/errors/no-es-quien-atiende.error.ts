// Feature M2-009
import { ErrorDominio } from './error-dominio';

export class NoEsQuienAtiendeError extends ErrorDominio {
  constructor() {
    super(
      'NO_ES_QUIEN_ATIENDE',
      403,
      'Solo el veterinario que tomó la cita puede devolverla a la sala.',
    );
  }
}
