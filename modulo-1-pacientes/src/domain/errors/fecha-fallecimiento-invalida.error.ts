// Feature M1-005
import { ErrorDominio } from './error-dominio';

/** La fecha de fallecimiento está fuera del rango posible: antes del nacimiento o después de hoy (FR-001). */
export class FechaFallecimientoInvalidaError extends ErrorDominio {
  constructor(mensaje: string = 'La fecha debe estar entre el nacimiento y hoy.') {
    super('FECHA_FALLECIMIENTO_INVALIDA', 400, mensaje, [
      { campo: 'fecha', problema: 'Debe estar entre el nacimiento y hoy' },
    ]);
  }
}
