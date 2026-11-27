// Feature BASE
import {
  DatosInvalidosError,
  DependenciaNoDisponibleError,
  ErrorDominio,
  NoAutenticadoError,
  ProhibidoError,
  SedeNoPermitidaError,
  SobreEventoInvalidoError,
  VersionEnConflictoError,
  esCodigoNoDisponible,
} from '../../../src/domain/errors/error-dominio';
import {
  CODIGOS_NO_DISPONIBLE,
  ERRORES_GLOBALES,
} from '../../../src/domain/errors/errores-globales';

describe('errores de dominio y errores globales', () => {
  it('cada error global lleva el HTTP del plan', () => {
    expect(new DatosInvalidosError([{ campo: 'a', problema: 'b' }])).toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      http: 400,
    });
    expect(new NoAutenticadoError()).toMatchObject({ codigo: 'NO_AUTENTICADO', http: 401 });
    expect(new ProhibidoError()).toMatchObject({ codigo: 'PROHIBIDO', http: 403 });
    expect(new SedeNoPermitidaError()).toMatchObject({ codigo: 'SEDE_NO_PERMITIDA', http: 403 });
    expect(new VersionEnConflictoError()).toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
      http: 409,
    });
    expect(new SobreEventoInvalidoError('x')).toMatchObject({
      codigo: 'SOBRE_EVENTO_INVALIDO',
      http: 422,
    });
  });

  it('las dependencias caídas son 424 con su código <MODULO>_NO_DISPONIBLE', () => {
    for (const codigo of CODIGOS_NO_DISPONIBLE) {
      const error = new DependenciaNoDisponibleError(codigo);
      expect(error).toMatchObject({ codigo, http: 424 });
      expect(error.message).toBe(ERRORES_GLOBALES[codigo].mensaje);
      expect(esCodigoNoDisponible(codigo)).toBe(true);
    }
    expect(esCodigoNoDisponible('PROHIBIDO')).toBe(false);
  });

  it('las features crean sus errores extendiendo ErrorDominio y el nombre de la clase queda en name', () => {
    class MascotaNoEncontradaError extends ErrorDominio {
      constructor() {
        super('MASCOTA_NO_ENCONTRADA', 404, 'No existe la mascota');
      }
    }
    const error = new MascotaNoEncontradaError();
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('MascotaNoEncontradaError');
    expect(error.http).toBe(404);
  });

  it('el catálogo global cubre los códigos del plan y ninguno es 5xx', () => {
    expect(Object.keys(ERRORES_GLOBALES).sort()).toEqual(
      [
        'DATOS_INVALIDOS',
        'ERROR_INESPERADO',
        'FARMACIA_NO_DISPONIBLE',
        'NO_AUTENTICADO',
        'PACIENTES_NO_DISPONIBLE',
        'PLATAFORMA_NO_DISPONIBLE',
        'PROHIBIDO',
        'SEDE_NO_PERMITIDA',
        'VERSION_EN_CONFLICTO',
      ].sort(),
    );
    for (const { http } of Object.values(ERRORES_GLOBALES)) expect(http).toBeLessThan(500);
    expect(ERRORES_GLOBALES.ERROR_INESPERADO.http).toBe(422);
  });
});
