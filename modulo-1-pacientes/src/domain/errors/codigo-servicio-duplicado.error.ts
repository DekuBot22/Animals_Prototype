// Feature M1-002
import { ErrorDominio } from './error-dominio';

export class CodigoServicioDuplicadoError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe un servicio con ese código.') {
    super('CODIGO_SERVICIO_DUPLICADO', 409, mensaje);
  }
}
