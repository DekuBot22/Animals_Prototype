// Feature M1-003
import { ErrorDominio } from './error-dominio';

export const LARGO_MINIMO_BUSQUEDA = 2;

/** La búsqueda de tutores necesita al menos 2 caracteres (FR-005). */
export class BusquedaMuyCortaError extends ErrorDominio {
  constructor(mensaje: string = 'La búsqueda necesita al menos 2 caracteres.') {
    super('BUSQUEDA_MUY_CORTA', 400, mensaje);
  }
}
