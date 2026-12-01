// Feature M1-003
import { ErrorDominio } from './error-dominio';

/** Ya hay un tutor de la clínica con ese tipo y número de documento (BR-002, SC-001). */
export class DocumentoDuplicadoError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe un tutor con ese tipo y número de documento.') {
    super('DOCUMENTO_DUPLICADO', 409, mensaje);
  }
}
