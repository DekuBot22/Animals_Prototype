// Feature M4-012
import { ErrorDominio } from './error-dominio';

export class OrdenNoEncontradaError extends ErrorDominio {
  constructor() {
    super('ORDEN_NO_ENCONTRADA', 404, 'La orden de compra no existe.');
  }
}
