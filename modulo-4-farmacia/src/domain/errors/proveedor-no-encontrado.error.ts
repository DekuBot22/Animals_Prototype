// Feature M4-001
import { ErrorDominio } from './error-dominio';

/** El proveedor no existe en la clínica (también cuando es de otra clínica o el id no es un uuid). */
export class ProveedorNoEncontradoError extends ErrorDominio {
  constructor(mensaje: string = 'El proveedor no existe en la clínica.') {
    super('PROVEEDOR_NO_ENCONTRADO', 404, mensaje);
  }
}
