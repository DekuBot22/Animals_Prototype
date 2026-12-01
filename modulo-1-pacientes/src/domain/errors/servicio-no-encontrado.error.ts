// Feature M1-002
import { ErrorDominio } from './error-dominio';

/** El servicio no existe en la clínica o está archivado (el archivado ya no se edita ni se consulta). */
export class ServicioNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El servicio no existe o está archivado.') {
    super('SERVICIO_NO_ENCONTRADO', 404, mensaje);
  }
}
