// Feature M4-003
import { ErrorDominio } from './error-dominio';

/** El proveedor existe pero está inactivo: no recibe entradas ni órdenes nuevas. */
export class ProveedorInactivoError extends ErrorDominio {
  constructor(mensaje: string = 'El proveedor está inactivo.') {
    super('PROVEEDOR_INACTIVO', 409, mensaje);
  }
}
