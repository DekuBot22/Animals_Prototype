// Feature BASE
// Error base de las reglas de negocio: código estable + HTTP + mensaje + detalles opcionales.
// El HTTP es un número plano (el dominio no importa ningún framework); el ExceptionFilter global
// lo traduce a `ErrorApi`. Las features crean sus errores extendiendo esta clase.
import {
  CODIGOS_NO_DISPONIBLE,
  ERRORES_GLOBALES,
  type CodigoNoDisponible,
} from './errores-globales';

export interface DetalleError {
  campo: string;
  problema: string;
}

export class ErrorDominio extends Error {
  constructor(
    readonly codigo: string,
    readonly http: number,
    mensaje: string,
    readonly detalles?: DetalleError[],
    readonly extras?: Record<string, unknown>,
  ) {
    super(mensaje);
    this.name = new.target.name;
  }
}

export class DatosInvalidosError extends ErrorDominio {
  constructor(
    detalles: DetalleError[] = [],
    mensaje: string = ERRORES_GLOBALES.DATOS_INVALIDOS.mensaje,
  ) {
    super('DATOS_INVALIDOS', ERRORES_GLOBALES.DATOS_INVALIDOS.http, mensaje, detalles);
  }
}

export class NoAutenticadoError extends ErrorDominio {
  constructor(mensaje: string = ERRORES_GLOBALES.NO_AUTENTICADO.mensaje) {
    super('NO_AUTENTICADO', ERRORES_GLOBALES.NO_AUTENTICADO.http, mensaje);
  }
}

export class ProhibidoError extends ErrorDominio {
  constructor(mensaje: string = ERRORES_GLOBALES.PROHIBIDO.mensaje) {
    super('PROHIBIDO', ERRORES_GLOBALES.PROHIBIDO.http, mensaje);
  }
}

export class SedeNoPermitidaError extends ErrorDominio {
  constructor(mensaje: string = ERRORES_GLOBALES.SEDE_NO_PERMITIDA.mensaje) {
    super('SEDE_NO_PERMITIDA', ERRORES_GLOBALES.SEDE_NO_PERMITIDA.http, mensaje);
  }
}

export class VersionEnConflictoError extends ErrorDominio {
  constructor(mensaje: string = ERRORES_GLOBALES.VERSION_EN_CONFLICTO.mensaje) {
    super('VERSION_EN_CONFLICTO', ERRORES_GLOBALES.VERSION_EN_CONFLICTO.http, mensaje);
  }
}

/** Una dependencia (otro módulo) no respondió: 424 `<MODULO>_NO_DISPONIBLE`, reintentable. */
export class DependenciaNoDisponibleError extends ErrorDominio {
  constructor(codigo: CodigoNoDisponible, mensaje?: string) {
    super(codigo, ERRORES_GLOBALES[codigo].http, mensaje ?? ERRORES_GLOBALES[codigo].mensaje);
  }
}

export function esCodigoNoDisponible(codigo: string): codigo is CodigoNoDisponible {
  return (CODIGOS_NO_DISPONIBLE as readonly string[]).includes(codigo);
}

/** Un sobre de evento no cumple el contrato (es un defecto del publicador, no del usuario). */
export class SobreEventoInvalidoError extends ErrorDominio {
  constructor(mensaje: string, detalles?: DetalleError[]) {
    super('SOBRE_EVENTO_INVALIDO', 422, mensaje, detalles);
  }
}
