// Feature M3-010
import { ErrorDominio } from './error-dominio';

export class DatosAdquirienteIncompletosError extends ErrorDominio {
  constructor() {
    super(
      'DATOS_ADQUIRIENTE_INCOMPLETOS',
      409,
      'Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo).',
    );
  }
}
