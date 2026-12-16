// Feature M3-010
import { ErrorDominio } from './error-dominio';

export class CuentaSinCargosError extends ErrorDominio {
  constructor() {
    super('CUENTA_SIN_CARGOS', 409, 'No hay cargos pendientes seleccionados para facturar.');
  }
}
