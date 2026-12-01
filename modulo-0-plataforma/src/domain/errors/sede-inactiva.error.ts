// Feature M0-004
import { ErrorDominio } from './error-dominio';

export class SedeInactivaError extends ErrorDominio {
  constructor(mensaje: string = 'No se puede asignar una sede inactiva.') {
    super('SEDE_INACTIVA', 409, mensaje, [
      { campo: 'sedes', problema: 'Incluye una sede inactiva' },
    ]);
  }
}
