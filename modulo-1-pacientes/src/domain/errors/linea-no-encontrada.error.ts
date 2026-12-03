// Feature M1-010
import { ErrorDominio } from './error-dominio';

/** La línea (servicio o insumo) no está en la atención indicada de la clínica. */
export class LineaNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La línea no existe en la atención.') {
    super('LINEA_NO_ENCONTRADA', 404, mensaje);
  }
}
