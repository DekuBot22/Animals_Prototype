// Feature M4-003
import { ErrorDominio } from './error-dominio';

/** Medicamentos y vacunas exigen código de lote y fecha de vencimiento (BR-001). */
export class LoteObligatorioError extends ErrorDominio {
  constructor(mensaje: string = 'Este producto exige código de lote y fecha de vencimiento.') {
    super('LOTE_OBLIGATORIO', 400, mensaje);
  }
}
