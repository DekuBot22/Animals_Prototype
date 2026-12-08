// Feature M4-012
import { ErrorDominio } from './error-dominio';

export class ProveedorSinEmailError extends ErrorDominio {
  constructor() {
    super('PROVEEDOR_SIN_EMAIL', 409, 'El proveedor no tiene correo para enviar la orden.');
  }
}
