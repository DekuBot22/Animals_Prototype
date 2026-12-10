// Feature M2-002
import { ErrorDominio } from './error-dominio';

export class JaulaNoEncontradaError extends ErrorDominio {
  constructor() {
    super('JAULA_NO_ENCONTRADA', 404, 'La jaula no existe en la sede o está archivada.');
  }
}

export class JaulaDuplicadaError extends ErrorDominio {
  constructor() {
    super('JAULA_DUPLICADA', 409, 'Ya existe una jaula con ese código en la sede.');
  }
}

export class JaulaOcupadaError extends ErrorDominio {
  constructor() {
    super('JAULA_OCUPADA', 409, 'La jaula tiene un paciente.');
  }
}

export class TarifaInvalidaError extends ErrorDominio {
  constructor() {
    super('TARIFA_INVALIDA', 400, 'La tarifa debe ser un decimal >= 0 con máximo 2 decimales.');
  }
}
