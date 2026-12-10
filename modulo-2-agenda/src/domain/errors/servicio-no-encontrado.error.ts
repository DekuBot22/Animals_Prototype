// Feature M2-004
import { ErrorDominio } from './error-dominio';

export class ServicioNoEncontradoError extends ErrorDominio {
  constructor() {
    super('SERVICIO_NO_ENCONTRADO', 404, 'El servicio no existe o está archivado.');
  }
}
