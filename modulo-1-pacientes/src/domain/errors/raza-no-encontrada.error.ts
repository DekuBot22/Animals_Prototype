// Feature M1-001
import { ErrorDominio } from './error-dominio';

/** Decisión de implementación (por confirmar): el plan no nombra el 404 de `PUT /admin/razas/{razaId}`. */
export class RazaNoEncontradaError extends ErrorDominio {
  constructor(mensaje: string = 'La raza no existe en la clínica.') {
    super('RAZA_NO_ENCONTRADA', 404, mensaje);
  }
}
