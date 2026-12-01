// Feature M0-004
import { ErrorDominio } from './error-dominio';

export class TarjetaProfesionalRequeridaError extends ErrorDominio {
  constructor(mensaje: string = 'Un veterinario necesita tarjeta profesional.') {
    super('TARJETA_PROFESIONAL_REQUERIDA', 400, mensaje, [
      { campo: 'tarjetaProfesional', problema: 'Obligatoria para el rol veterinario' },
    ]);
  }
}
