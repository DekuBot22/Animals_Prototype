// Feature M4-012
import { ErrorDominio } from './error-dominio';

export class OrdenNoEditableError extends ErrorDominio {
  constructor() {
    super('ORDEN_NO_EDITABLE', 409, 'La orden ya no está en borrador o está cerrada.');
  }
}
