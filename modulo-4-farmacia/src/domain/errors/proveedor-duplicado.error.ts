// Feature M4-001
import { ErrorDominio } from './error-dominio';

/** Ya hay un proveedor de la clínica con ese NIT (SC-001). */
export class ProveedorDuplicadoError extends ErrorDominio {
  constructor(mensaje: string = 'Ya existe un proveedor con ese NIT.') {
    super('PROVEEDOR_DUPLICADO', 409, mensaje);
  }
}
