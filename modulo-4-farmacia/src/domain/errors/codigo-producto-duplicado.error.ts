// Feature M4-002
import { ErrorDominio } from './error-dominio';

/** Ya hay un producto de la clínica con ese código (índice único `clinica_id, codigo`). */
export class CodigoProductoDuplicadoError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe un producto con ese código.') {
    super('CODIGO_PRODUCTO_DUPLICADO', 409, mensaje);
  }
}
