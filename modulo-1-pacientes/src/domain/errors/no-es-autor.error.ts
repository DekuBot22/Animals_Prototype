// Feature M1-009
import { ErrorDominio } from './error-dominio';

/** Solo el autor edita, finaliza o descarta su borrador. */
export class NoEsAutorError extends ErrorDominio {
  constructor(
    mensaje: string = 'Solo el veterinario que inició la atención puede editarla o finalizarla.',
  ) {
    super('NO_ES_AUTOR', 403, mensaje);
  }
}
